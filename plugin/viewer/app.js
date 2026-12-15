// MapVX viewer page. Plain script, no build step: the plugin ships it as is.
// Every string that comes from MapVX data is written with textContent, never as HTML.
;(() => {
  "use strict"

  const KEY_STORAGE = "mapvx.viewer.key"
  const PLACES_COLLAPSED_STORAGE = "mapvx.viewer.placesCollapsed"
  const MAP_READY_TIMEOUT_MS = 20000
  const WATCHDOG_INTERVAL_MS = 500
  /** A frame gap longer than this counts as this much drawing time, no more. */
  const FRAME_GAP_CAP_MS = 250
  /** With no frame for this long, the page is not being drawn. */
  const FRAME_STALL_MS = 1500
  /** Where the map opens before its places are known. */
  const INITIAL_ZOOM = 18
  /** How close the camera goes when it frames a floor or moves to a place. */
  const FRAME_MAX_ZOOM = 21
  const PLACE_ZOOM = 20
  const FRAME_PADDING = { top: 48, bottom: 48, left: 48, right: 48 }
  const MARKER_PADDING = { top: 72, bottom: 72, left: 120, right: 120 }
  /** With this many places or more, the outermost few are left out of the frame. */
  const TRIM_FROM = 20
  const TRIM_SHARE = 0.03
  const MAX_SEARCH_RESULTS = 200
  const HIGHLIGHT_FILL = "#9cc2ff"
  const HIGHLIGHT_BORDER = "#1f6feb"
  const HIGHLIGHT_BORDER_WIDTH = 3

  const elements = {
    mapSelect: document.getElementById("map-select"),
    floorSelect: document.getElementById("floor-select"),
    status: document.getElementById("status"),
    statusPill: document.getElementById("status-pill"),
    statusClear: document.getElementById("status-clear"),
    alert: document.getElementById("alert"),
    alertText: document.getElementById("alert-text"),
    alertClose: document.getElementById("alert-close"),
    map: document.getElementById("map"),
    places: document.getElementById("places"),
    placesToggle: document.getElementById("places-toggle"),
    placeSearch: document.getElementById("place-search"),
    placeCount: document.getElementById("place-count"),
    placeList: document.getElementById("place-list"),
    notice: document.getElementById("notice"),
    noticeTitle: document.getElementById("notice-title"),
    noticeText: document.getElementById("notice-text"),
  }

  const state = {
    sdk: null,
    map: null,
    loadId: 0,
    /** The map's own place: its title and floors. */
    mapPlace: null,
    /** Places inside the map that a visitor may see. */
    places: [],
    /** Every place inside the map, hidden ones included: what an audit reads. */
    allPlaces: [],
    /** "user" once someone is signed in: who reads MapVX for this page (viewer/auth.js). */
    mode: null,
    /** Language of route instructions. */
    lang: "es",
    /** Signed in: whether the account is MapVX staff, and the client shown. */
    account: null,
    /** Signed in: reads the portal's usage analytics of the client shown (viewer/auth.js). */
    analytics: null,
    /** MapVX staff: the style chosen in the header (`{ ref, theme, label }`), or null for the client's. */
    styleChoice: null,
    /** MapVX staff: reads and loads the styles of the header's style switch (viewer/auth.js). */
    styles: null,
    floorLabels: new Map(),
    selectedId: null,
    /** The pin of the selected place, if one is on the map. */
    markerId: null,
    /** This launch's key: the page presents it on every private request. */
    key: null,
    /** The maps of the selector, as `{ value, label }`. */
    maps: [],
    /** Pins added by Claude with `viewer_add_markers`. */
    addedMarkerIds: [],
    /** What the marks on the map are, for viewer_inline_map: the map itself cannot be asked. */
    marks: { highlighted: [], markers: [], route: null },
    /** Signed in: reads one portal API path as the person (viewer/auth.js), for the layout mode. */
    portal: null,
    /** "production" or "staging": where this viewer reads MapVX. */
    environment: "production",
    /** The layout editor's draft drawn over the map (viewer/layout.js). */
    layout: null,
    /** Settles once the first map has loaded or failed; commands wait for it. */
    ready: null,
  }
  let markReady = () => {}
  state.ready = new Promise((resolve) => {
    markReady = resolve
  })

  // A blocked request is otherwise silent: the map just stays empty.
  document.addEventListener("securitypolicyviolation", (event) => {
    console.warn(
      `Blocked by the viewer's content security policy: ${event.effectiveDirective} ${event.blockedURI}`
    )
  })

  /**
   * The pill over the map: what is on it now (a place, a route, an error). Empty when there
   * is nothing to add to what the header already says. Its × clears what is marked.
   */
  const setStatus = (text, kind = "info") => {
    // An error reads in full in a strip under the header; the pill keeps one line for the rest.
    const isError = kind === "error" && Boolean(text)
    elements.alertText.textContent = isError ? text : ""
    elements.alert.hidden = !isError
    const pillText = isError ? "" : text
    elements.status.textContent = pillText
    elements.statusPill.dataset.kind = kind
    elements.statusPill.title = pillText
    elements.statusPill.hidden = !pillText
    elements.statusClear.hidden = !hasMarks()
  }

  /** Whether anything on the map can be cleared: a selection, highlights, a route or markers. */
  const hasMarks = () =>
    Boolean(state.map) &&
    Boolean(
      state.selectedId ||
      state.marks.highlighted.length ||
      state.marks.route ||
      state.addedMarkerIds.length
    )

  /** Which part of the page shows: starting, sign-in, notice or map (see app.css). */
  const setView = (view) => {
    document.body.dataset.view = view
  }

  const showNotice = (title, text) => {
    elements.noticeTitle.textContent = title
    elements.noticeText.textContent = text
    elements.notice.hidden = false
    setView("notice")
  }

  const hideNotice = () => {
    elements.notice.hidden = true
    setView("map")
  }

  /** The messages of an error and its causes, outermost first. */
  const describe = (error) => {
    const parts = []
    for (let current = error; current && parts.length < 4; current = current.cause) {
      const message = String(current.message ?? current)
      if (message && !parts.includes(message)) parts.push(message)
    }
    return parts.join(" — ") || "Unknown error"
  }

  /**
   * The launch key arrives in the fragment of the address Claude opens. It is
   * kept for this tab only and removed from the address bar at once.
   */
  const takeLaunchKey = () => {
    const match = /[#&]k=([\w-]+)/.exec(location.hash)
    let stored = null
    try {
      if (match) sessionStorage.setItem(KEY_STORAGE, match[1])
      stored = sessionStorage.getItem(KEY_STORAGE)
    } catch {
      // Storage can be unavailable; the key from the fragment still works for this load.
    }
    if (match) history.replaceState(null, "", location.pathname + location.search)
    return match ? match[1] : stored
  }

  const loadSession = async (key) => {
    const response = await fetch("/session", { headers: { "x-viewer-key": key ?? "" } })
    if (!response.ok) return null
    return response.json()
  }

  const fillSelect = (select, options, selected) => {
    select.replaceChildren(
      ...options.map(({ value, label }) => {
        const option = document.createElement("option")
        option.value = value
        option.textContent = label
        return option
      })
    )
    if (selected !== undefined) select.value = selected
    select.disabled = options.length === 0
  }

  const byTitle = (a, b) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true })

  /** A place with no floor list is outdoors or spans the map: it belongs to every floor. */
  const isHidden = (place) => Boolean(place.hidePlace) || place.visibility === "hidden"

  const isOnFloor = (place, floorKey) =>
    !place.inFloors?.length || place.inFloors.includes(floorKey)

  const currentFloor = () => state.map?.getCurrentFloor() ?? ""

  const floorLabel = (floorKey) => state.floorLabels.get(floorKey) ?? ""

  const categoryOf = (place) => place.localizedCategory || place.category || ""

  // ── Places list ────────────────────────────────────────────────────────────

  const SVG_NS = "http://www.w3.org/2000/svg"

  /** The place's logo in a circle, or the design system's place glyph when it has none or it fails to load. */
  const placeThumb = (place) => {
    const thumb = document.createElement("span")
    thumb.className = "place-thumb"
    const glyph = () => {
      const svg = document.createElementNS(SVG_NS, "svg")
      svg.setAttribute("aria-hidden", "true")
      const use = document.createElementNS(SVG_NS, "use")
      use.setAttribute("href", "#icon-place")
      svg.append(use)
      return svg
    }
    if (typeof place.logo === "string" && place.logo.startsWith("https://")) {
      const image = document.createElement("img")
      image.alt = ""
      image.loading = "lazy"
      image.decoding = "async"
      image.referrerPolicy = "no-referrer"
      image.addEventListener("error", () => image.replaceWith(glyph()), { once: true })
      image.src = place.logo
      thumb.append(image)
    } else {
      thumb.append(glyph())
    }
    return thumb
  }

  const placeButton = (place, { showFloor }) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "place"
    button.dataset.placeId = place.mapvxId
    if (place.mapvxId === state.selectedId) button.setAttribute("aria-current", "true")

    button.append(placeThumb(place))

    const body = document.createElement("span")
    body.className = "place-body"
    const title = document.createElement("span")
    title.className = "place-title"
    title.textContent = place.title || place.mapvxId
    body.append(title)

    const category = categoryOf(place)
    const floor = showFloor && place.inFloors?.length ? floorLabel(place.inFloors[0]) : ""
    if (category || floor) {
      const line = document.createElement("span")
      line.className = "place-meta"
      if (category) {
        const text = document.createElement("span")
        text.className = "place-category"
        text.textContent = category
        line.append(text)
      }
      if (floor) {
        // Wayfinding facts such as the floor are tags, not prose (design system v2).
        const tag = document.createElement("span")
        tag.className = "tag"
        tag.textContent = floor
        line.append(tag)
      }
      body.append(line)
    }
    button.append(body)

    const item = document.createElement("li")
    item.append(button)
    return item
  }

  /** Without a search the list is the current floor; a search looks through the whole map. */
  const renderPlaces = () => {
    const query = elements.placeSearch.value.trim().toLocaleLowerCase()
    const floorKey = currentFloor()
    let shown
    let summary
    if (query) {
      const matches = state.places.filter(
        (place) =>
          place.title.toLocaleLowerCase().includes(query) ||
          categoryOf(place).toLocaleLowerCase().includes(query)
      )
      shown = matches.slice(0, MAX_SEARCH_RESULTS)
      summary =
        matches.length > shown.length
          ? `First ${shown.length} of ${matches.length} matches in this map`
          : `${matches.length} ${matches.length === 1 ? "match" : "matches"} in this map`
    } else {
      shown = state.places.filter((place) => isOnFloor(place, floorKey))
      const label = floorLabel(floorKey)
      summary = `${shown.length} ${shown.length === 1 ? "place" : "places"}${label ? ` on ${label}` : ""}`
    }

    elements.placeCount.textContent = summary
    if (shown.length === 0) {
      const empty = document.createElement("li")
      empty.className = "place-empty"
      empty.textContent = query ? "No place matches that search." : "This floor has no places."
      elements.placeList.replaceChildren(empty)
      return
    }
    elements.placeList.replaceChildren(
      ...shown.map((place) => placeButton(place, { showFloor: Boolean(query) }))
    )
  }

  // ── Collapsing the places card ─────────────────────────────────────────────

  /** Whether the card was left collapsed: a per-browser preference, lost harmlessly without storage. */
  const readPlacesCollapsed = () => {
    try {
      return localStorage.getItem(PLACES_COLLAPSED_STORAGE) === "true"
    } catch {
      return false
    }
  }

  /** Collapsed, the card is only its search field and leaves the map uncovered. */
  const setPlacesCollapsed = (collapsed) => {
    elements.places.dataset.collapsed = String(collapsed)
    const label = collapsed ? "Show the list of places" : "Hide the list of places"
    elements.placesToggle.setAttribute("aria-expanded", String(!collapsed))
    elements.placesToggle.setAttribute("aria-label", label)
    elements.placesToggle.title = label
    try {
      localStorage.setItem(PLACES_COLLAPSED_STORAGE, String(collapsed))
    } catch {
      // Only the preference is lost.
    }
  }

  const markSelected = ({ scroll }) => {
    for (const button of elements.placeList.querySelectorAll(".place")) {
      const isSelected = button.dataset.placeId === state.selectedId
      if (isSelected) button.setAttribute("aria-current", "true")
      else button.removeAttribute("aria-current")
      if (isSelected && scroll) button.scrollIntoView({ block: "nearest" })
    }
  }

  /** The outline of a place's shape on the map, or null when the map has none for it. */
  const outlineOf = (placeId) => {
    const geometry = state.map.getIndoorAreaByPlaceId(placeId)?.geometry
    const ring =
      geometry?.type === "Polygon"
        ? geometry.coordinates[0]
        : geometry?.type === "MultiPolygon"
          ? geometry.coordinates.flatMap((polygon) => polygon[0])
          : null
    return ring?.length ? ring.map(([lng, lat]) => ({ lat, lng })) : null
  }

  const removePin = () => {
    if (state.markerId) state.map.removeMarker(state.markerId)
    state.markerId = null
  }

  /** Some maps have no shape linked to a place, so nothing gets colored there: mark it with a pin. */
  const pinIfUnshaped = (place) => {
    if (state.selectedId !== place.mapvxId || outlineOf(place.mapvxId)) return
    removePin()
    state.markerId = state.map.addMarker({
      coordinate: place.position,
      color: HIGHLIGHT_BORDER,
      ...(place.inFloors?.length ? { floorId: currentFloor() } : { allFloors: true }),
    })
  }

  const focusPlace = (place) => {
    // Explicit colors: a style's own "selected" color can be too close to its base to notice.
    state.map.setPlacesAsSelected([place.mapvxId], HIGHLIGHT_FILL)
    state.map.addBorderToPlaces([place.mapvxId], HIGHLIGHT_BORDER, HIGHLIGHT_BORDER_WIDTH)
    removePin()
    const outline = outlineOf(place.mapvxId)
    if (outline) {
      // Frame the whole shape: a fixed zoom cuts a large store and leaves a small one tiny.
      state.map.fitCoordinates(outline, {
        padding: visiblePadding(FRAME_PADDING),
        // Closer than this, a small shop fills the view and its surroundings are lost.
        maxZoom: PLACE_ZOOM,
        animate: true,
        duration: 600,
      })
      return
    }
    // The shape may only be known once its tiles load around the place: look again after the move.
    state.map.updateCamera(
      {
        center: place.position,
        zoom: Math.max(state.map.getZoomLevel(), PLACE_ZOOM),
        animate: true,
        duration: 600,
      },
      () => pinIfUnshaped(place)
    )
  }

  /** Selects a place from the list or from a click on the map, changing floor when it is elsewhere. */
  const selectPlace = (placeId, { fromMap = false } = {}) => {
    const place = state.places.find((candidate) => candidate.mapvxId === placeId)
    if (!place || !state.map) return null
    state.selectedId = place.mapvxId
    setStatus([place.title, categoryOf(place)].filter(Boolean).join(" — "))

    const floorKey = currentFloor()
    if (isOnFloor(place, floorKey)) {
      focusPlace(place)
    } else {
      const target = place.inFloors[0]
      elements.floorSelect.value = target
      state.map.updateFloor(target, { onComplete: () => focusPlace(place) })
    }
    // A place picked on the map may not be in a filtered list: show its floor again.
    if (fromMap && elements.placeSearch.value) elements.placeSearch.value = ""
    renderPlaces()
    markSelected({ scroll: true })
    return place
  }

  /** Drops the selected place: its color, border and pin. Highlights asked for by Claude come back. */
  const clearSelection = () => {
    if (!state.selectedId || !state.map) return
    state.selectedId = null
    removePin()
    state.map.clearColoredPlaces()
    state.map.clearBorderedPlaces()
    const { highlighted } = state.marks
    if (highlighted.length) {
      state.map.setPlacesAsSelected(highlighted, HIGHLIGHT_FILL)
      state.map.addBorderToPlaces(highlighted, HIGHLIGHT_BORDER, HIGHLIGHT_BORDER_WIDTH)
    }
    markSelected({ scroll: false })
    setStatus(state.marks.route ? `Route: ${routeTitle()}` : "")
  }

  const routeTitle = () => {
    const { from, to } = state.marks.route ?? {}
    const title = (id) => state.places.find((place) => place.mapvxId === id)?.title ?? id
    return `${title(from)} → ${title(to)}`
  }

  /** Centers the camera on the places of a floor, so a small map is not a dot on its block. */
  const frameFloor = (floorKey) => {
    const onFloor = state.places.filter(
      (place) => place.inFloors?.includes(floorKey) && place.position
    )
    const positions = (
      onFloor.length ? onFloor : state.places.filter((place) => place.position)
    ).map((place) => place.position)
    if (positions.length < 2) return
    // A few places with a wrong position would otherwise zoom the whole floor away.
    const trim = positions.length >= TRIM_FROM ? Math.floor(positions.length * TRIM_SHARE) : 0
    const range = (values) => {
      const sorted = [...values].sort((a, b) => a - b)
      return [sorted[trim], sorted[sorted.length - 1 - trim]]
    }
    const [south, north] = range(positions.map((position) => position.lat))
    const [west, east] = range(positions.map((position) => position.lng))
    state.map.fitCoordinates(
      [
        { lat: south, lng: west },
        { lat: north, lng: east },
      ],
      { padding: visiblePadding(FRAME_PADDING), maxZoom: FRAME_MAX_ZOOM, animate: false }
    )
  }

  // ── Map ────────────────────────────────────────────────────────────────────

  const destroyMap = () => {
    if (!state.map) return
    try {
      state.map.destroyMap()
    } catch {
      // A map that never finished loading may have nothing to tear down.
    }
    state.map = null
    elements.map.replaceChildren()
  }

  /**
   * Time during which the page was actually drawing. A page in a hidden pane or a
   * background tab gets no animation frames, and MapLibre waits for one before it
   * loads a style, so wall-clock time there says nothing about the map.
   */
  const createFrameClock = () => {
    let drawn = 0
    let last = performance.now()
    let lastFrameAt = last
    let stopped = false
    const tick = (now) => {
      if (stopped) return
      drawn += Math.min(now - last, FRAME_GAP_CAP_MS)
      last = now
      lastFrameAt = performance.now()
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    return {
      drawnMs: () => drawn,
      isDrawing: () => performance.now() - lastFrameAt < FRAME_STALL_MS,
      stop: () => {
        stopped = true
      },
    }
  }

  /**
   * The navigation area the backend configures for a map, as the MapVX directory applies it:
   * the configuration's `pointsOfInterest` together with every place's position. Null when the
   * map configures none, so the map stays free to pan.
   */
  const configuredBounds = (configuration, places) => {
    const points = configuration?.pointsOfInterest
    if (!Array.isArray(points) || points.length === 0) return null
    const coordinates = [...points, ...places.map((place) => place.position)].filter(
      (point) => Number.isFinite(point?.lat) && Number.isFinite(point?.lng)
    )
    return coordinates.length > 1 ? coordinates : null
  }

  /**
   * Gives the map its venue back. With the user's token, SDK 4.10 reads the venue's detail from
   * /api/portal/place, whose answer carries no id, and builds the map with no venue at all
   * (`parentPlaceId` null). The map then paints only the areas marked `public_place`, so a venue
   * whose stores are not (Cenco La Reina) shows an empty floor; one whose detail came from the
   * SDK's cache drew fine. `place` carries the id (see showMap), so handing it over again, and
   * re-applying its floor, restores the venue, its floors and its sub-places.
   */
  const restoreVenue = (map, place) => {
    try {
      map.setParentPlace(place, false)
      map.updateFloor(map.getCurrentFloor())
    } catch (error) {
      console.warn(`The map's venue could not be set: ${describe(error)}`)
    }
  }

  /** Whether a style draws in 3D: it has extrusions, which only show with the camera tilted. */
  const isStyle3D = (style) =>
    style?.layers?.some((layer) => layer.type === "fill-extrusion") ?? false

  const STYLE_3D_PITCH = 50

  /**
   * The 3D scene published for a map in the 3D editor (its GLB models), or null. Most maps have
   * none, and a scene that cannot be read leaves the map in 2D instead of failing it.
   */
  const publishedScene = (mapId) =>
    (state.sdk.getScene3DConfig?.(mapId) ?? Promise.resolve(null)).catch((error) => {
      console.warn(`The 3D scene of this map could not be loaded: ${describe(error)}`)
      return null
    })

  /**
   * Whether the map should open in 3D for `scene`: it has models to draw, and no style chosen in
   * the header (staff) is a flat one, which the SDK would not draw models over.
   */
  const opensIn3D = (scene, style) =>
    scene?.models?.enabled !== false &&
    (scene?.models?.assets?.length ?? 0) > 0 &&
    (!style || isStyle3D(style))

  /** A map pin's outline, for a destination with no logo. */
  const PIN_GLYPH =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg>'

  /**
   * The end of a route as MapVX's web apps draw it: a green dot where it starts, and the
   * destination's logo in a badge outlined in blue where it ends, each with the place's name.
   */
  const routePinElement = (kind, place) => {
    const pin = document.createElement("div")
    pin.className = `route-pin route-pin-${kind}`
    if (kind === "end") {
      const badge = document.createElement("span")
      badge.className = "route-pin-badge"
      if (typeof place.logo === "string" && place.logo.startsWith("https://")) {
        const logo = document.createElement("img")
        logo.alt = ""
        logo.decoding = "async"
        logo.referrerPolicy = "no-referrer"
        logo.src = place.logo
        badge.append(logo)
      } else {
        badge.innerHTML = PIN_GLYPH
      }
      pin.append(badge)
    }
    const label = document.createElement("span")
    label.className = "route-pin-label"
    label.textContent = place.title
    pin.append(label)
    return pin
  }

  const SCENE_3D_LIBRARIES_URL = "/vendor/mapvx-3d/index.js"
  let scene3DLibraries = null

  /**
   * Loads three.js and deck.gl for a map that opens in 3D. The SDK's UMD build leaves them out and
   * asks for them with `require(name)` once its 3D scene starts, so the page answers those calls
   * from the vendored bundle. Loaded once, and only for maps with models: most maps never need
   * its 2.8 MB. A failed load is not kept, so the next 3D map tries again.
   */
  const load3DLibraries = () => {
    scene3DLibraries ??= new Promise((resolve, reject) => {
      const script = document.createElement("script")
      script.src = SCENE_3D_LIBRARIES_URL
      script.onload = () => {
        const modules = globalThis.MapVX3DLibs?.modules
        if (!modules) {
          reject(new Error("the 3D libraries file did not define them"))
          return
        }
        globalThis.require ??= (name) => {
          if (Object.hasOwn(modules, name)) return modules[name]
          const error = new Error(`Cannot find module '${name}'`)
          error.code = "MODULE_NOT_FOUND"
          throw error
        }
        resolve()
      }
      script.onerror = () => {
        script.remove()
        reject(new Error("the 3D libraries could not be downloaded"))
      }
      document.head.append(script)
    }).catch((error) => {
      scene3DLibraries = null
      throw error
    })
    return scene3DLibraries
  }

  /**
   * The scene to open the map with: `scene` when the map opens in 3D and the libraries loaded,
   * otherwise null, so the map opens in 2D rather than tilted over models it cannot draw.
   */
  const usableScene = async (scene, style) => {
    if (!opensIn3D(scene, style)) return null
    try {
      await load3DLibraries()
      return scene
    } catch (error) {
      console.warn(`The 3D scene is shown in 2D: ${describe(error)}`)
      return null
    }
  }

  const createMap = (place, configuration, style, scene) =>
    new Promise((resolve, reject) => {
      const clock = createFrameClock()
      const finish = () => {
        clearInterval(watchdog)
        clock.stop()
      }
      const watchdog = setInterval(() => {
        if (clock.drawnMs() > MAP_READY_TIMEOUT_MS) {
          finish()
          reject(
            new Error("The map did not finish loading. Check this account's access to this map.")
          )
        } else {
          setStatus(clock.isDrawing() ? "Loading map…" : "Waiting for the viewer to be visible…")
        }
      }, WATCHDOG_INTERVAL_MS)
      const map = state.sdk.createMap(elements.map, {
        zoom: INITIAL_ZOOM,
        center: place.position,
        parentPlaceId: place.mapvxId,
        // The backend's zoom limits for this map (limitZoomOut, limitZoomIn), applied by the SDK
        // from the start, so the camera never opens outside them and snaps back.
        ...(configuration ? { configuration } : {}),
        // A style chosen in the header (staff) replaces the client's; a 3D one opens tilted.
        ...(style ? { style, pitch: isStyle3D(style) ? STYLE_3D_PITCH : 0 } : {}),
        // A published 3D scene draws its GLB models over the map, which opens tilted to show them.
        ...(opensIn3D(scene, style)
          ? { mode: "3D", scene3D: { enabled: true, models: scene.models }, pitch: STYLE_3D_PITCH }
          : {}),
        onMapReady: () => {
          restoreVenue(map, place)
          finish()
          resolve(map)
        },
        // SDK 4.8+: a style or place that cannot be read fails at once instead of timing out.
        onMapError: (error) => {
          finish()
          const status = error?.cause?.status ? ` (${error.cause.status})` : ""
          reject(new Error(`The map could not be loaded${status}: ${error?.message ?? error}`))
        },
        onFloorChange: (floorId) => {
          elements.floorSelect.value = floorId
          renderPlaces()
        },
      })
      state.map = map
    })

  const STYLE_PROBE_TIMEOUT_MS = 6000

  /** Source addresses with stray spaces around them, as some registry styles have, fail to load. */
  const trimSourceUrls = (style) => {
    for (const source of Object.values(style.sources ?? {})) {
      if (typeof source.url === "string") source.url = source.url.trim()
      if (Array.isArray(source.tiles))
        source.tiles = source.tiles.map((tile) => String(tile).trim())
    }
    return style
  }

  /** Whether the style's indoor tiles answer: some registry styles point to hosts that are gone. */
  const indoorTilesAnswer = async (style) => {
    const source = style.sources?.indoorequal
    const url = source?.url ?? source?.tiles?.[0]
    if (!url) return true
    const probe = source.url ? url : url.replace("{z}/{x}/{y}", "0/0/0")
    try {
      const response = await fetch(probe, { signal: AbortSignal.timeout(STYLE_PROBE_TIMEOUT_MS) })
      return response.ok || response.status === 204 || response.status === 404
    } catch {
      return false
    }
  }

  /**
   * The style chosen in the header for `mapId`: `{ style }`, or `{ warning }` with the reason the
   * map falls back to the client's own style. `{}` when nothing was chosen.
   */
  const chosenStyle = async (mapId) => {
    const choice = state.styleChoice
    if (!choice || !state.styles) return {}
    try {
      const style = trimSourceUrls(await state.styles.load(choice.ref, mapId, choice.theme))
      if (!(await indoorTilesAnswer(style))) {
        return {
          warning: `"${choice.label}" points to indoor tiles that do not answer; showing the client's style.`,
        }
      }
      return { style }
    } catch (error) {
      return {
        warning: `"${choice.label}" could not be loaded (${describe(error)}); showing the client's style.`,
      }
    }
  }

  /** Loads a map. Resolves with null once it is drawn, or with why it is not. */
  const showMap = async (mapId) => {
    const loadId = (state.loadId += 1)
    const isCurrent = () => loadId === state.loadId
    const superseded = "Another map was opened before this one finished loading."
    destroyMap()
    state.layout?.reset()
    state.mapPlace = null
    state.places = []
    state.allPlaces = []
    state.selectedId = null
    state.markerId = null
    state.addedMarkerIds = []
    state.marks = { highlighted: [], markers: [], route: null }
    state.floorLabels = new Map()
    elements.places.hidden = true
    elements.placeSearch.value = ""
    fillSelect(elements.floorSelect, [])
    setStatus("Loading map…")
    try {
      // The map's configuration loads with its detail. Without it the map still opens, unrestricted.
      const configurationRequest = (
        state.sdk.getConfiguration?.(mapId) ?? Promise.resolve(null)
      ).catch((error) => {
        console.warn(`The configuration of this map could not be loaded: ${describe(error)}`)
        return null
      })
      // The 3D scene loads with the detail too; it is known before the map is created.
      const sceneRequest = publishedScene(mapId)
      const place = await state.sdk.getPlaceDetail(mapId)
      if (!isCurrent()) return superseded
      if (!place?.position) throw new Error("This place has no position to center the map on.")
      // The signed-in detail (/api/portal/place) leaves the place's own id out: it is the one asked for.
      if (!place.mapvxId) place.mapvxId = mapId
      // The places load while the map does; a map without its list is still worth showing.
      const placesRequest = state.sdk.getSubPlaces(mapId).catch((error) => {
        console.warn(`The places of this map could not be loaded: ${describe(error)}`)
        return []
      })
      const configuration = await configurationRequest
      if (!isCurrent()) return superseded
      const { style, warning: styleWarning } = await chosenStyle(mapId)
      if (!isCurrent()) return superseded
      const scene = await usableScene(await sceneRequest, style)
      if (!isCurrent()) return superseded
      const map = await createMap(place, configuration, style, scene)
      if (!isCurrent()) return superseded

      state.mapPlace = place
      const floors = (place.innerFloors ?? []).map((floor) => ({
        value: floor.key,
        label: floor.name || floor.shortName || String(floor.level),
      }))
      state.floorLabels = new Map(floors.map((floor) => [floor.value, floor.label]))
      fillSelect(elements.floorSelect, floors, map.getCurrentFloor())

      const url = new URL(location.href)
      url.searchParams.set("map", mapId)
      history.replaceState(null, "", url.pathname + url.search)
      document.title = `${place.title} — MapVX viewer`
      // The header already names the map; a chosen style that could not be used is worth saying.
      setStatus(styleWarning ?? "", styleWarning ? "error" : "info")

      const places = await placesRequest
      if (!isCurrent()) return superseded
      state.allPlaces = [...places].sort(byTitle)
      state.places = state.allPlaces.filter((candidate) => !isHidden(candidate))
      elements.places.hidden = false
      renderPlaces()
      elements.placeList.scrollTop = 0
      map.resize?.()
      // Panning stays inside the area the backend configures for this map, as in the directory.
      const bounds = configuredBounds(configuration, state.places)
      if (bounds) map.setMaxBounds(bounds)
      frameFloor(map.getCurrentFloor())
      map.startClickListener((placeId) => selectPlace(placeId, { fromMap: true }))
      return null
    } catch (error) {
      if (!isCurrent()) return superseded
      destroyMap()
      setStatus(describe(error), "error")
      return describe(error)
    }
  }

  // ── Commands from Claude ───────────────────────────────────────────────────
  //
  // The plugin's server streams commands to this page (Server-Sent Events read with
  // `fetch`, so the launch key travels in a header) and the page posts each answer back.

  const COMMAND_RETRY_MIN_MS = 1000
  const COMMAND_RETRY_MAX_MS = 15000
  const MAX_TOOL_RESULTS = 50

  /** A failure the tool reports to Claude as is. */
  class CommandError extends Error {}

  const sameText = (a, b) =>
    String(a ?? "").toLocaleLowerCase() === String(b ?? "").toLocaleLowerCase()

  const requireMap = () => {
    if (!state.sdk)
      throw new CommandError("Nothing can be shown yet: nobody is signed in to the viewer.")
    if (!state.map || !state.mapPlace)
      throw new CommandError("No map is shown yet. Use viewer_show_map first.")
  }

  /** A place of the current map by id, by its own code, or by its exact name when only one place has it. */
  const findPlace = (reference) => {
    const byId = state.places.find((place) => place.mapvxId === reference)
    if (byId) return byId
    const byCode = state.places.filter(
      (place) => place.clientId && sameText(place.clientId, reference)
    )
    if (byCode.length === 1) return byCode[0]
    const byName = state.places.filter((place) => sameText(place.title, reference))
    if (byName.length === 1) return byName[0]
    if (byCode.length > 1 || byName.length > 1) {
      throw new CommandError(
        `More than one place in ${state.mapPlace.title} matches "${reference}". Use sdk_place_search and pass an id.`
      )
    }
    throw new CommandError(
      `No place of ${state.mapPlace.title} matches "${reference}". Use sdk_place_search.`
    )
  }

  const findFloor = (reference) => {
    const floors = state.mapPlace?.innerFloors ?? []
    const floor = floors.find(
      (candidate) =>
        candidate.key === reference ||
        sameText(candidate.name, reference) ||
        sameText(candidate.shortName, reference) ||
        String(candidate.level) === String(reference).trim()
    )
    if (!floor) {
      const names = [...state.floorLabels.values()].join(", ")
      throw new CommandError(`The map has no floor "${reference}". Its floors: ${names || "none"}.`)
    }
    return floor.key
  }

  /**
   * `base` plus the part of the map the places card covers, so what is framed lands in the
   * open part of the map: left of the card when it floats at the side, above it when it sits
   * at the bottom of a narrow pane. Plain `base` when the card is hidden or would leave too
   * little map to frame in.
   */
  const visiblePadding = (base) => {
    if (elements.places.hidden) return base
    const map = elements.map.getBoundingClientRect()
    const card = elements.places.getBoundingClientRect()
    if (map.width === 0 || map.height === 0 || card.width === 0) return base
    const padding = { ...base }
    if (card.width < map.width / 2)
      padding.left = Math.max(base.left, card.right - map.left + base.left / 2)
    else padding.bottom = Math.max(base.bottom, map.bottom - card.top + base.bottom / 2)
    const tooWide = padding.left + padding.right > map.width - 120
    const tooTall = padding.top + padding.bottom > map.height - 120
    return tooWide || tooTall ? base : padding
  }

  const floorSummary = (floorKey) => ({ key: floorKey, name: floorLabel(floorKey) })

  /** Moves the camera to show every coordinate: centered on one, fitted around several. */
  const frameCoordinates = (coordinates, base = FRAME_PADDING) => {
    if (coordinates.length === 0) return
    const padding = visiblePadding(base)
    if (coordinates.length === 1) {
      state.map.updateCamera({
        center: coordinates[0],
        zoom: PLACE_ZOOM,
        animate: true,
        duration: 600,
      })
      return
    }
    state.map.fitCoordinates(coordinates, {
      padding,
      maxZoom: PLACE_ZOOM,
      animate: true,
      duration: 600,
    })
  }

  const placeSummary = (place) => ({
    id: place.mapvxId,
    code: place.clientId ?? null,
    title: place.title,
    category: categoryOf(place) || null,
    floors: (place.inFloors ?? []).map(floorLabel).filter(Boolean),
    position: place.position ? { lat: place.position.lat, lng: place.position.lng } : null,
  })

  const viewerState = () => ({
    map: state.mapPlace ? { id: state.mapPlace.mapvxId, title: state.mapPlace.title } : null,
    floor: state.map ? floorSummary(currentFloor()) : null,
    floors: [...state.floorLabels.entries()].map(([key, name]) => ({ key, name })),
    selected: state.selectedId
      ? placeSummary(state.places.find((place) => place.mapvxId === state.selectedId))
      : null,
    places: state.places.length,
    markers: state.addedMarkerIds.length,
  })

  const changeFloor = (floorKey) =>
    new Promise((resolve) => {
      if (currentFloor() === floorKey) return resolve()
      elements.floorSelect.value = floorKey
      state.map.updateFloor(floorKey, {
        onComplete: () => {
          renderPlaces()
          state.layout?.syncFloor()
          resolve()
        },
      })
    })

  const openMap = async (mapId) => {
    if (!state.sdk)
      throw new CommandError("Nothing can be shown yet: nobody is signed in to the viewer.")
    if (state.mapPlace?.mapvxId === mapId && state.map) return
    if (!state.maps.some((option) => option.value === mapId)) {
      state.maps = [{ value: mapId, label: mapId }, ...state.maps]
      fillSelect(elements.mapSelect, state.maps)
    }
    elements.mapSelect.value = mapId
    const failure = await showMap(mapId)
    if (failure) throw new CommandError(failure)
  }

  const clearMarks = () => {
    if (!state.map) return
    state.map.removeAllRoutes()
    state.map.clearColoredPlaces()
    state.map.clearBorderedPlaces()
    removePin()
    for (const id of state.addedMarkerIds) state.map.removeMarker(id)
    state.addedMarkerIds = []
    state.marks = { highlighted: [], markers: [], route: null }
    state.selectedId = null
    markSelected({ scroll: false })
  }

  const MAX_LISTED_PLACES = 500
  const MAX_ROUTE_STEPS = 60
  const IDLE_TIMEOUT_MS = 10000

  /** What an audit needs to know about one place. Booleans and counts, not the content itself. */
  const placeAudit = (place, floorName) => ({
    ...placeSummary(place),
    floors: (place.inFloors ?? []).map(floorName),
    generalCategory: place.generalCategory || null,
    hidden: isHidden(place),
    visibility: place.visibility ?? null,
    hasDescription: Boolean(String(place.description ?? place.shortDescription ?? "").trim()),
    hasLogo: Boolean(place.logo),
    images: place.images?.length ?? 0,
    hasOpeningHours: Boolean(place.openingHours),
    tags: place.tags ?? [],
  })

  const countBy = (values) => {
    const counts = {}
    for (const value of values) counts[value] = (counts[value] ?? 0) + 1
    return counts
  }

  /**
   * Whether the page gets animation frames right now. A hidden Browser pane or a
   * background tab gets none (and still reports itself visible), and then nothing
   * that waits for the map to draw ever finishes.
   */
  const drawsFrames = () =>
    new Promise((resolve) => {
      // A hidden pane still lets the odd frame through: ask for a few in a short window.
      const NEEDED = 3
      let frames = 0
      const timer = setTimeout(() => resolve(false), 500)
      const tick = () => {
        frames += 1
        if (frames >= NEEDED) {
          clearTimeout(timer)
          resolve(true)
        } else {
          requestAnimationFrame(tick)
        }
      }
      requestAnimationFrame(tick)
    })

  const HIDDEN_VIEWER =
    "The viewer is not being drawn: the Browser pane or the browser tab is hidden. Bring it to the front, then try again."

  /**
   * Resolves true once the tiles in view have loaded and stayed loaded for a moment,
   * or false after a while. MapLibre's "idle" event is no use here: the SDK keeps the
   * map repainting, so it may never fire.
   */
  const waitForTiles = async () => {
    const SETTLED_MS = 400
    const POLL_MS = 100
    const deadline = performance.now() + IDLE_TIMEOUT_MS
    let loadedSince = null
    // Give the camera move a frame to request its tiles; a hidden page gets none.
    if (!(await drawsFrames())) return false
    while (performance.now() < deadline) {
      if (state.map.map.areTilesLoaded()) {
        loadedSince ??= performance.now()
        if (performance.now() - loadedSince >= SETTLED_MS) return true
      } else {
        loadedSince = null
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS))
    }
    return false
  }

  /** Every place of a floor in view, none trimmed, so each one's tiles are loaded. */
  const frameWholeFloor = (places) => {
    const positions = places.map((place) => place.position)
    if (positions.length === 0) return
    if (positions.length === 1) {
      state.map.updateCamera({ center: positions[0], zoom: PLACE_ZOOM, animate: false })
      return
    }
    state.map.fitCoordinates(positions, {
      padding: FRAME_PADDING,
      maxZoom: PLACE_ZOOM,
      animate: false,
    })
  }

  const routeFailure = (error) =>
    window.MapVX.isAccessDeniedError?.(error)
      ? "This account may not compute routes on this map (403)."
      : `The route could not be computed (${describe(error)}).`

  // ---- What viewer_inline_map sends to the chat --------------------------------------------
  // The inline map draws the same style as this page, but it may reach no network and must hold no
  // credential. So the page sends the style's layers and, in place of its tile, sprite and glyph
  // addresses, what it read from them: the features of the tiles in view, the images and the
  // glyph ranges. No address or key leaves the page.

  /** The page answers through a body of at most 4 MiB (server/viewerServer.ts). */
  const INLINE_MAP_MAX_BYTES = 3.5 * 1024 * 1024
  /**
   * Tile geometry travels at 1e-6° (about 10 cm) without the points that add nothing at that
   * precision: a z15–16 tile cannot tell points closer than ~15 cm apart, and the basemap around a
   * venue (buildings, streets, land cover) is most of what the chat receives.
   */
  /** The inline map's frame, width over height. */
  const INLINE_FRAME_ASPECT = 2
  /**
   * How much the area spans beyond the places: the widget fits them inside a 48 px padding, so its
   * 380 px frame shows a third more than they span, and a little more is there to pan to.
   */
  const INLINE_AREA_MARGIN = 1.4
  /** Views the camera visits each way to read the area: no more than this, whatever the window. */
  const INLINE_MAX_VIEWS_ACROSS = 4
  /** About 400 m: the least height of the area, for a floor of one or two places. */
  const INLINE_AREA_MIN_SIZE = 0.004
  const COORDINATE_PRECISION = 1e6
  const SIMPLIFY_TOLERANCE = 1 / COORDINATE_PRECISION
  const roundPoint = ([x, y]) => [
    Math.round(x * COORDINATE_PRECISION) / COORDINATE_PRECISION,
    Math.round(y * COORDINATE_PRECISION) / COORDINATE_PRECISION,
  ]
  /** Squared distance from `point` to the segment `a`–`b`. */
  const segmentDistance2 = ([x, y], [ax, ay], [bx, by]) => {
    const dx = bx - ax
    const dy = by - ay
    const length2 = dx * dx + dy * dy
    const t = length2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2)) : 0
    const px = ax + t * dx - x
    const py = ay + t * dy - y
    return px * px + py * py
  }
  /** Douglas–Peucker over rounded points, without repeated points. */
  const simplifyLine = (points) => {
    const rounded = []
    for (const point of points.map(roundPoint)) {
      const last = rounded.at(-1)
      if (!last || last[0] !== point[0] || last[1] !== point[1]) rounded.push(point)
    }
    if (rounded.length <= 2) return rounded
    const keep = new Uint8Array(rounded.length)
    keep[0] = keep[rounded.length - 1] = 1
    const stack = [[0, rounded.length - 1]]
    const tolerance2 = SIMPLIFY_TOLERANCE * SIMPLIFY_TOLERANCE
    while (stack.length) {
      const [first, last] = stack.pop()
      let farthest = -1
      let distance2 = tolerance2
      for (let i = first + 1; i < last; i++) {
        const d2 = segmentDistance2(rounded[i], rounded[first], rounded[last])
        if (d2 > distance2) {
          farthest = i
          distance2 = d2
        }
      }
      if (farthest < 0) continue
      keep[farthest] = 1
      stack.push([first, farthest], [farthest, last])
    }
    return rounded.filter((_, i) => keep[i])
  }
  /** A ring stays a ring: closed, with at least four points, or as it was rounded. */
  const simplifyRing = (ring) => {
    const simplified = simplifyLine(ring)
    return simplified.length >= 4 ? simplified : ring.map(roundPoint)
  }
  const compactGeometry = ({ type, coordinates }) => {
    switch (type) {
      case "Point":
        return roundPoint(coordinates)
      case "MultiPoint":
        return coordinates.map(roundPoint)
      case "LineString":
        return simplifyLine(coordinates)
      case "MultiLineString":
        return coordinates.map(simplifyLine)
      case "Polygon":
        return coordinates.map(simplifyRing)
      case "MultiPolygon":
        return coordinates.map((polygon) => polygon.map(simplifyRing))
      default:
        return coordinates
    }
  }

  const toBase64 = (buffer) => {
    const bytes = new Uint8Array(buffer)
    let text = ""
    for (let i = 0; i < bytes.length; i += 0x8000)
      text += String.fromCodePoint(...bytes.subarray(i, i + 0x8000))
    return btoa(text)
  }

  /** The inline map finds the place under a click by this property (widget/main.js). */
  const PLACE_PROPERTY = "ref"
  /** Comparisons whose legacy filter form names a property as their first operand. */
  const LEGACY_FILTER_OPERATORS = new Set([
    "==",
    "!=",
    "<",
    ">",
    "<=",
    ">=",
    "in",
    "!in",
    "has",
    "!has",
  ])

  /**
   * The feature properties the style reads, per `source/source-layer`: those its filters, layout
   * and paint name (`get`, `has`, legacy filters, `{token}` strings), and apart those its labels
   * show. A layer that reads every property (`["properties"]`) keeps them all (`all`).
   */
  const propertiesUsed = (layers) => {
    const bySourceLayer = new Map()
    for (const layer of layers) {
      if (!layer["source-layer"]) continue
      const key = `${layer.source}/${layer["source-layer"]}`
      const entry = bySourceLayer.get(key) ?? {
        used: new Set([PLACE_PROPERTY]),
        text: new Set(),
        all: false,
      }
      bySourceLayer.set(key, entry)
      const visit = (value, into) => {
        if (typeof value === "string") {
          for (const [, name] of value.matchAll(/\{([^}]+)\}/g))
            into.forEach((set) => set.add(name))
          return
        }
        if (Array.isArray(value)) {
          const [operator, first] = value
          if (operator === "properties") entry.all = true
          if (typeof first === "string" && !first.startsWith("$")) {
            if (operator === "get" || operator === "has" || operator === "!has")
              into.forEach((set) => set.add(first))
            else if (LEGACY_FILTER_OPERATORS.has(operator)) entry.used.add(first)
          }
          value.forEach((item) => visit(item, into))
        } else if (value && typeof value === "object") {
          Object.values(value).forEach((item) => visit(item, into))
        }
      }
      visit(layer.filter, [entry.used])
      for (const [name, value] of Object.entries(layer.layout ?? {})) {
        visit(value, name === "text-field" ? [entry.used, entry.text] : [entry.used])
      }
      visit(layer.paint, [entry.used])
    }
    return bySourceLayer
  }

  /** Bounds of a web-mercator tile, in degrees. */
  const tileBounds = ({ z, x, y }) => {
    const n = 2 ** z
    const lat = (row) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * row) / n))) * 180) / Math.PI
    return {
      west: (x / n) * 360 - 180,
      east: ((x + 1) / n) * 360 - 180,
      north: lat(y),
      south: lat(y + 1),
    }
  }
  const tileTouches = (tile, area) => {
    const bounds = tileBounds(tile)
    return (
      bounds.west <= area.east &&
      bounds.east >= area.west &&
      bounds.south <= area.north &&
      bounds.north >= area.south
    )
  }

  /**
   * A feature cut to the area, with the inline map's own cuts (vendor/inline-geometry.js), or null
   * when nothing of it is inside. The inline map still cuts each piece to its tile.
   */
  const cutToArea = (geometry, area) => {
    const { clipLine, clipRing } = window.MapVXInlineGeometry
    const { type, coordinates } = geometry
    const inside = ([x, y]) =>
      x >= area.west && x <= area.east && y >= area.south && y <= area.north
    const part = (single, parts) =>
      parts.length === 0
        ? null
        : parts.length === 1
          ? { type: single, coordinates: parts[0] }
          : { type: `Multi${single}`, coordinates: parts }
    switch (type) {
      case "Point":
        return inside(coordinates) ? geometry : null
      case "MultiPoint":
        return part("Point", coordinates.filter(inside))
      case "LineString":
        return part("LineString", clipLine(coordinates, area))
      case "MultiLineString":
        return part(
          "LineString",
          coordinates.flatMap((line) => clipLine(line, area))
        )
      case "Polygon":
      case "MultiPolygon": {
        const polygons = type === "Polygon" ? [coordinates] : coordinates
        const cut = []
        for (const [outer, ...holes] of polygons) {
          const kept = clipRing(outer, area)
          if (kept) cut.push([kept, ...holes.map((hole) => clipRing(hole, area)).filter(Boolean)])
        }
        return part("Polygon", cut)
      }
      default:
        return geometry
    }
  }

  /**
   * What the inline map shows first: it draws flat and fits the floor's places, its route and its
   * markers into a frame about twice as wide as tall (widget/index.html, 380 px high). The area is
   * that frame around them, with a margin. The viewer, often tilted, also loads tiles out to the
   * horizon: those stay here.
   */
  const inlineArea = (points) => {
    if (!points.length) return null
    const lngs = points.map(([lng]) => lng)
    const lats = points.map(([, lat]) => lat)
    const west = Math.min(...lngs)
    const east = Math.max(...lngs)
    const south = Math.min(...lats)
    const north = Math.max(...lats)
    const centerLat = (south + north) / 2
    // A degree of longitude is this many degrees of latitude long, here.
    const lngScale = Math.cos((centerLat * Math.PI) / 180)
    const height = Math.max(
      north - south,
      ((east - west) * lngScale) / INLINE_FRAME_ASPECT,
      INLINE_AREA_MIN_SIZE
    )
    const halfLat = (height / 2) * INLINE_AREA_MARGIN
    const halfLng = (((height * INLINE_FRAME_ASPECT) / 2) * INLINE_AREA_MARGIN) / lngScale
    const centerLng = (west + east) / 2
    return {
      west: centerLng - halfLng,
      east: centerLng + halfLng,
      south: centerLat - halfLat,
      north: centerLat + halfLat,
    }
  }

  /**
   * The features of every source layer the style draws, from the tiles loaded now. MapLibre hands
   * them back tile by tile, each with its tile's buffer: they keep their tile so the inline map can
   * cut them to it. Tiles kept from another zoom while the camera moved are left out. Each keeps
   * only the properties the style reads: a basemap carries its names in dozens of languages, and
   * their glyphs alone would weigh tens of megabytes.
   */
  const readTileFeatures = (ml, style, used, area) => {
    const pairs = new Map()
    for (const layer of style.layers) {
      if (style.sources[layer.source]?.type !== "vector" || !layer["source-layer"]) continue
      pairs.set(`${layer.source}/${layer["source-layer"]}`, {
        source: layer.source,
        sourceLayer: layer["source-layer"],
      })
    }
    const layers = []
    for (const { source, sourceLayer } of pairs.values()) {
      const wanted = used.get(`${source}/${sourceLayer}`)
      const keep = (properties) =>
        !wanted || wanted.all
          ? properties
          : Object.fromEntries(Object.entries(properties).filter(([name]) => wanted.used.has(name)))
      const raw = ml.querySourceFeatures(source, { sourceLayer })
      const zoom = Math.max(-1, ...raw.map((feature) => feature.tile?.z ?? -1))
      const seen = new Set()
      const fragments = []
      for (const feature of raw) {
        if (feature.tile && feature.tile.z !== zoom) continue
        if (feature.tile && area && !tileTouches(feature.tile, area)) continue
        const geometry = feature.geometry
        if (!geometry?.coordinates) continue
        const inArea = area ? cutToArea(geometry, area) : geometry
        if (!inArea) continue
        const fragment = {
          g: { type: inArea.type, coordinates: compactGeometry(inArea) },
          t: feature.tile ? [feature.tile.z, feature.tile.x, feature.tile.y] : null,
          p: keep(feature.properties ?? {}),
        }
        // An overzoomed tile repeats its parent's features: keep one copy per tile.
        const key = JSON.stringify([fragment.t, feature.id ?? null, fragment.g.coordinates])
        if (seen.has(key)) continue
        seen.add(key)
        fragments.push(fragment)
      }
      layers.push({ source, sourceLayer, fragments })
    }
    return layers
  }

  /** PNG of each image already sent, by id and size: the sprite does not change while the page lives. */
  const encodedImages = new Map()

  /**
   * Every image the map holds (sprite icons and the logos the SDK adds), as PNG. Encoded with
   * `toDataURL`, which is synchronous: the Browser pane takes about a second per asynchronous
   * `convertToBlob`, which over ~150 icons outlasts the command's time.
   */
  const readImages = (ml, wanted) => {
    const images = []
    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d", { willReadFrequently: true })
    for (const id of ml.listImages()) {
      if (wanted && !wanted.has(id)) continue
      const image = ml.getImage(id)
      const pixels = image?.data
      if (!pixels?.width || !pixels?.height) continue
      const key = `${id}\u0000${pixels.width}x${pixels.height}`
      let png = encodedImages.get(key)
      if (!png) {
        canvas.width = pixels.width
        canvas.height = pixels.height
        context.putImageData(
          new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height),
          0,
          0
        )
        png = canvas.toDataURL("image/png").slice("data:image/png;base64,".length)
        encodedImages.set(key, png)
      }
      images.push({
        id,
        png,
        pixelRatio: image.pixelRatio ?? 1,
        sdf: Boolean(image.sdf),
        ...(image.stretchX ? { stretchX: image.stretchX } : {}),
        ...(image.stretchY ? { stretchY: image.stretchY } : {}),
        ...(image.content ? { content: image.content } : {}),
      })
    }
    return images
  }

  /**
   * Every value an image expression could give for a feature: each branch of a `case`, `match`,
   * `coalesce` or `step`, whatever its condition, so it may name more than the map draws but never
   * less. `null` when the expression uses something this does not follow: then every image goes.
   */
  const possibleNames = (value, properties) => {
    if (typeof value === "string") {
      return new Set([
        value.replaceAll(/\{([^}]+)\}/g, (_, name) => String(properties[name] ?? "")),
      ])
    }
    if (typeof value === "number" || typeof value === "boolean" || value == null) return new Set()
    if (!Array.isArray(value)) {
      // A legacy function: `{ stops: [[zoom, value], ...] }`.
      if (!Array.isArray(value.stops)) return null
      return unionOf(value.stops.map(([, stop]) => possibleNames(stop, properties)))
    }
    const [operator, ...args] = value
    switch (operator) {
      case "literal":
        return typeof args[0] === "string" ? new Set([args[0]]) : new Set()
      case "get": {
        if (args.length > 1) return null
        const found = properties[args[0]]
        return typeof found === "string" ? new Set([found]) : new Set()
      }
      case "image":
      case "to-string":
        return possibleNames(args[0], properties)
      case "coalesce":
        return unionOf(args.map((arg) => possibleNames(arg, properties)))
      case "case":
        return unionOf(
          args
            .filter((_, i) => i % 2 === 1 || i === args.length - 1)
            .map((arg) => possibleNames(arg, properties))
        )
      case "match":
        return unionOf(
          args
            .slice(1)
            .filter((_, i, rest) => i % 2 === 1 || i === rest.length - 1)
            .map((arg) => possibleNames(arg, properties))
        )
      case "step":
        return unionOf(
          args
            .filter((_, i) => i === 1 || (i > 1 && i % 2 === 1))
            .map((arg) => possibleNames(arg, properties))
        )
      case "concat": {
        let names = new Set([""])
        for (const arg of args) {
          const parts = possibleNames(arg, properties)
          if (!parts) return null
          const next = new Set()
          for (const name of names) for (const part of parts) next.add(name + part)
          names = next
        }
        return names
      }
      default:
        return null
    }
  }
  const unionOf = (sets) => {
    if (sets.some((set) => set === null)) return null
    return new Set(sets.flatMap((set) => [...set]))
  }

  /** Layout and paint properties that name an image. */
  const IMAGE_PROPERTIES = [
    ["layout", "icon-image"],
    ["paint", "fill-pattern"],
    ["paint", "line-pattern"],
    ["paint", "background-pattern"],
    ["paint", "fill-extrusion-pattern"],
  ]

  /** The images the features sent can ask for, or `null` to send every image. */
  const imagesWanted = (layers, tileLayers) => {
    const fragmentsOf = new Map(
      tileLayers.map(({ source, sourceLayer, fragments }) => [
        `${source}/${sourceLayer}`,
        fragments,
      ])
    )
    const wanted = new Set()
    for (const layer of layers) {
      for (const [group, name] of IMAGE_PROPERTIES) {
        const value = layer[group]?.[name]
        if (value === undefined) continue
        const features = layer["source-layer"]
          ? (fragmentsOf.get(`${layer.source}/${layer["source-layer"]}`) ?? []).map(({ p }) => p)
          : [{}]
        for (const properties of features) {
          const names = possibleNames(value, properties)
          if (!names) return null
          names.forEach((id) => wanted.add(id))
        }
      }
    }
    return wanted
  }

  /** Font stacks named by the style's text layers: every list of plain font names in `text-font`. */
  const fontStacksOf = (layers) => {
    const stacks = new Set()
    const visit = (value) => {
      if (!Array.isArray(value)) return
      if (
        value.length &&
        value.every((item) => typeof item === "string") &&
        value.some((item) => item.includes(" "))
      ) {
        stacks.add(value.join(","))
        return
      }
      value.forEach(visit)
    }
    for (const layer of layers) visit(layer.layout?.["text-font"])
    return [...stacks]
  }

  /**
   * The glyph ranges the labels need, read from the style's glyph host by this page (which may
   * reach it) and sent as bytes: the address, and any key in it, stays here.
   */
  const readGlyphs = async (glyphsUrl, layers, tileLayers, used) => {
    if (!glyphsUrl) return {}
    const ranges = new Set([0])
    // Source layers with something to label: only their text layers need fonts.
    const labelled = new Set()
    for (const { source, sourceLayer, fragments } of tileLayers) {
      const shown = used.get(`${source}/${sourceLayer}`)?.text
      if (!shown?.size) continue
      for (const { p } of fragments) {
        for (const [name, value] of Object.entries(p)) {
          if (typeof value !== "string" || !shown.has(name)) continue
          labelled.add(`${source}/${sourceLayer}`)
          for (const character of value)
            ranges.add(Math.floor(character.codePointAt(0) / 256) * 256)
        }
      }
    }
    const glyphs = {}
    const reads = []
    const textLayers = layers.filter(
      (layer) => !layer["source-layer"] || labelled.has(`${layer.source}/${layer["source-layer"]}`)
    )
    for (const stack of fontStacksOf(textLayers)) {
      for (const start of ranges) {
        if (start > 0xffff) continue
        const range = `${start}-${start + 255}`
        const url = glyphsUrl
          .replace("{fontstack}", stack.split(",").map(encodeURIComponent).join(","))
          .replace("{range}", range)
        reads.push(
          fetch(url, { cache: "force-cache" })
            .then((response) => (response.ok ? response.arrayBuffer() : null))
            .then((buffer) => {
              if (buffer?.byteLength) glyphs[`${stack}/${range}`] = toBase64(buffer)
            })
            .catch(() => {})
        )
      }
    }
    await Promise.all(reads)
    return glyphs
  }

  /**
   * The features of the whole area, at the zoom the floor is framed at. A window narrower than the
   * chat's frame does not load the area's sides, and zooming out is not an answer: a map may forbid
   * it, and lower tiles generalize the floor. So the camera visits the area view by view, at the
   * same zoom, and each fragment is kept once. The caller puts the camera back.
   */
  const readAreaFeatures = async (ml, style, used, area) => {
    const byLayer = new Map()
    const seen = new Set()
    const take = () => {
      for (const layer of readTileFeatures(ml, style, used, area)) {
        const key = `${layer.source}/${layer.sourceLayer}`
        if (!byLayer.has(key)) byLayer.set(key, { ...layer, fragments: [] })
        for (const fragment of layer.fragments) {
          const id = JSON.stringify([key, fragment.t, fragment.g.coordinates, fragment.p])
          if (seen.has(id)) continue
          seen.add(id)
          byLayer.get(key).fragments.push(fragment)
        }
      }
    }
    take()
    if (area) {
      const view = ml.getBounds()
      const width = view.getEast() - view.getWest()
      const height = view.getNorth() - view.getSouth()
      const columns = Math.min(Math.ceil((area.east - area.west) / width), INLINE_MAX_VIEWS_ACROSS)
      const rows = Math.min(Math.ceil((area.north - area.south) / height), INLINE_MAX_VIEWS_ACROSS)
      if (columns > 1 || rows > 1) {
        for (let column = 0; column < columns; column++) {
          for (let row = 0; row < rows; row++) {
            ml.jumpTo({
              center: [
                area.west + ((column + 0.5) * (area.east - area.west)) / columns,
                area.south + ((row + 0.5) * (area.north - area.south)) / rows,
              ],
            })
            await waitForTiles()
            take()
          }
        }
      }
    }
    return [...byLayer.values()]
  }

  /** The style as drawn now (floor filters, highlight colors), without its network addresses. */
  const readStyle = async (ml, area) => {
    const style = ml.getStyle()
    const sources = {}
    for (const [id, source] of Object.entries(style.sources ?? {})) {
      if (source.type === "vector") sources[id] = { type: "vector" }
      // The SDK draws routes and shapes as GeoJSON sources: their data travels as is.
      else if (source.type === "geojson" && typeof source.data === "object") {
        sources[id] = {
          type: "geojson",
          data: source.data,
          ...(source.lineMetrics ? { lineMetrics: true } : {}),
        }
      }
    }
    const layers = style.layers.filter(
      (layer) => layer.type === "background" || sources[layer.source]
    )
    const used = propertiesUsed(layers)
    const tileLayers = await readAreaFeatures(ml, { layers, sources }, used, area)
    const [images, glyphs] = await Promise.all([
      readImages(ml, imagesWanted(layers, tileLayers)),
      readGlyphs(style.glyphs, layers, tileLayers, used),
    ])
    return { style: { sources, layers }, tiles: tileLayers, images, glyphs }
  }

  const commands = {
    getState: async () => ({
      ...viewerState(),
      mode: state.mode,
      account: state.account,
      layout: state.layout?.summary() ?? null,
    }),

    // The layout editor's draft (viewer/layout.js): read and previewed here, written by the connector.
    layoutShow: async (args) => layoutMode().show(args),
    layoutFeatures: async (args) => layoutMode().listFeatures(args),
    layoutPlaneImage: async (args) => layoutMode().planeImage(args),
    layoutPreview: async (args) => layoutMode().preview(args),
    layoutCapture: async (args) => layoutMode().capture(args),
    layoutHide: async () => layoutMode().hide(),

    listPlaces: async ({ map, floor, includeHidden, offset, limit }) => {
      if (!state.sdk)
        throw new CommandError("Nothing can be shown yet: nobody is signed in to the viewer.")
      const mapId = map ?? state.mapPlace?.mapvxId
      if (!mapId)
        throw new CommandError("No map is shown. Pass `map` or use viewer_show_map first.")
      const shown = mapId === state.mapPlace?.mapvxId
      const pool = shown
        ? state.allPlaces
        : [...(await state.sdk.getSubPlaces(mapId))].sort(byTitle)
      // Floor names are known only for the map on screen; elsewhere the floor keys are given.
      const floorName = shown ? (key) => floorLabel(key) || key : (key) => key
      if (floor && !shown)
        throw new CommandError("`floor` works on the map on screen only. Show the map first.")
      const floorKey = floor ? findFloor(floor) : null
      const selected = pool.filter(
        (place) =>
          (includeHidden || !isHidden(place)) && (!floorKey || place.inFloors?.includes(floorKey))
      )
      const floorCounts = countBy(
        selected.flatMap((place) => (place.inFloors?.length ? place.inFloors : ["(none)"]))
      )
      const byFloor = Object.fromEntries(
        Object.entries(floorCounts).map(([key, count]) => [floorName(key), count])
      )
      if (shown && !floorKey) {
        for (const name of state.floorLabels.values()) byFloor[name] ??= 0
      }
      const start = Math.max(0, offset)
      const page = selected.slice(start, start + Math.min(limit, MAX_LISTED_PLACES))
      return {
        map: {
          id: mapId,
          title: shown
            ? state.mapPlace.title
            : (state.maps.find((option) => option.value === mapId)?.label ?? null),
          shown,
        },
        summary: {
          total: pool.length,
          hidden: pool.filter(isHidden).length,
          matching: selected.length,
          byFloor,
          byCategory: countBy(selected.map((place) => categoryOf(place) || "(none)")),
        },
        offset: start,
        returned: page.length,
        places: page.map((place) => placeAudit(place, floorName)),
      }
    },

    checkShapes: async ({ floor }) => {
      requireMap()
      const floorKeys = floor ? [findFloor(floor)] : [...state.floorLabels.keys()]
      if (!(await drawsFrames())) throw new CommandError(HIDDEN_VIEWER)
      const selectedBefore = state.selectedId
      clearMarks()
      const floors = []
      for (const floorKey of floorKeys) {
        await changeFloor(floorKey)
        const onFloor = state.places.filter((place) => place.inFloors?.includes(floorKey))
        const located = onFloor.filter((place) => place.position)
        frameWholeFloor(located)
        const settled = await waitForTiles()
        const withoutShape = located.filter((place) => !outlineOf(place.mapvxId))
        floors.push({
          floor: floorSummary(floorKey),
          places: onFloor.length,
          withShape: located.length - withoutShape.length,
          withoutShape: withoutShape.map(placeSummary),
          withoutPosition: onFloor.filter((place) => !place.position).map(placeSummary),
          checked: settled,
        })
      }
      setStatus(
        `${state.mapPlace.title} — shapes checked on ${floors.length} ${floors.length === 1 ? "floor" : "floors"}`
      )
      return {
        map: { id: state.mapPlace.mapvxId, title: state.mapPlace.title },
        floors,
        note:
          "A place counts as shaped when the map draws an area for it once its floor is loaded. " +
          "`checked: false` means the map never finished drawing that floor (hidden viewer?): its result is not reliable." +
          (selectedBefore ? " The selection was cleared." : ""),
      }
    },

    // What viewer_inline_map draws in the chat: one floor as this page draws it, and the marks on it.
    // No credential and no MapVX address leaves the page: the inline map needs none.
    inlineMap: async ({ floor }) => {
      requireMap()
      const floorKey = floor ? findFloor(floor) : currentFloor()
      if (!(await drawsFrames())) throw new CommandError(HIDDEN_VIEWER)
      const ml = state.map.map
      const camera = {
        center: ml.getCenter(),
        zoom: ml.getZoom(),
        bearing: ml.getBearing(),
        pitch: ml.getPitch(),
      }
      const startFloor = currentFloor()
      if (floorKey !== startFloor) await changeFloor(floorKey)

      const onFloor = state.places.filter(
        (place) => !place.inFloors?.length || place.inFloors.includes(floorKey)
      )
      const located = onFloor.filter((place) => place.position)
      // What the inline map frames first, and its surroundings: the tiles to send.
      const area = inlineArea([
        ...located.map(({ position }) => [position.lng, position.lat]),
        ...(state.marks.route?.lines ?? [])
          .filter((line) => !line.floor || line.floor === floorKey)
          .flatMap((line) => line.points.map((point) => [point.lng, point.lat])),
        ...state.marks.markers
          .filter((marker) => !marker.floor || marker.floor === floorKey)
          .map((marker) => [marker.lng, marker.lat]),
      ])
      // Shapes are only known for loaded tiles: put the whole floor in view first, flat as the
      // inline map draws it. Tilted, the viewer loads tiles out to the horizon and none of the
      // ground behind the camera. The camera is put back below.
      ml.jumpTo({ pitch: 0 })
      frameWholeFloor(located)
      const settled = await waitForTiles()

      const round = (value) => Math.round(value * 1e6) / 1e6
      const places = onFloor.map((place) => ({
        id: place.mapvxId,
        title: place.title,
        category: categoryOf(place) || null,
        position: place.position
          ? { lat: round(place.position.lat), lng: round(place.position.lng) }
          : null,
        shaped: Boolean(state.map.getIndoorAreaByPlaceId(place.mapvxId)),
      }))

      let drawn
      try {
        drawn = await readStyle(ml, area)
      } finally {
        // Leave the viewer as it was.
        if (floorKey !== startFloor) await changeFloor(startFloor)
        ml.jumpTo(camera)
      }
      // The layout editor's draft, when the viewer shows it: its layers are in the style already.
      const layout = state.layout ? await state.layout.inline() : null
      const size = () => JSON.stringify(drawn).length + JSON.stringify(layout ?? {}).length
      // Past the answer's limit, the plan's picture goes first, then icons: the floor still draws.
      if (layout?.plane && size() > INLINE_MAP_MAX_BYTES) {
        layout.plane = null
        layout.planeProblem = "The floor plan was left out: it does not fit in the chat."
      }
      if (size() > INLINE_MAP_MAX_BYTES) drawn.images = []
      if (size() > INLINE_MAP_MAX_BYTES) {
        throw new CommandError(
          "This floor holds too much to draw in the chat. Use the viewer instead."
        )
      }

      const route = state.marks.route
      return {
        map: { id: state.mapPlace.mapvxId, title: state.mapPlace.title },
        floor: floorSummary(floorKey),
        floors: [...state.floorLabels.entries()].map(([key, name]) => ({ key, name })),
        camera: {
          lat: round(camera.center.lat),
          lng: round(camera.center.lng),
          zoom: camera.zoom,
          bearing: camera.bearing,
        },
        places,
        // The style, the features of its tiles, its images and glyphs (see readStyle).
        ...drawn,
        selected: state.selectedId,
        // Only the highlighted places of the floor drawn: those of other floors are not on this map.
        highlighted: state.marks.highlighted.filter((id) =>
          places.some((place) => place.id === id)
        ),
        markers: state.marks.markers.filter((marker) => !marker.floor || marker.floor === floorKey),
        route: route
          ? {
              from: route.from,
              to: route.to,
              lines: route.lines
                .filter((line) => !line.floor || line.floor === floorKey)
                .map((line) => line.points.map((point) => [round(point.lng), round(point.lat)])),
              otherFloors: [
                ...new Set(
                  route.lines.map((line) => line.floor).filter((key) => key && key !== floorKey)
                ),
              ].map((key) => floorLabel(key) || key),
            }
          : null,
        layout,
        checked: settled,
      }
    },

    // Personalization of the map shown (viewer/appearance.js), and the stores a kiosk's map
    // would show pins on: the located places of the floor shown, nearest to the map's centre.
    appearance: async ({ place }) => {
      requireMap()
      if (!state.portal) {
        throw new CommandError("Personalization needs the viewer signed in with a MapVX account.")
      }
      let read
      try {
        read = await window.MapVXAppearance.read(state.portal, place ?? state.mapPlace.mapvxId)
      } catch (error) {
        throw new CommandError(describe(error))
      }
      const floorKey = currentFloor()
      const center = state.map.map.getCenter()
      const round = (value) => Math.round(value * 1e6) / 1e6
      const stores = state.places
        .filter((candidate) => candidate.position)
        .map((candidate) => ({
          id: candidate.mapvxId,
          title: candidate.title,
          category: categoryOf(candidate) || null,
          categoryId: candidate.category || null,
          logo:
            typeof candidate.logo === "string" && candidate.logo.startsWith("https://")
              ? candidate.logo
              : null,
          floors: candidate.inFloors ?? [],
          position: { lat: round(candidate.position.lat), lng: round(candidate.position.lng) },
        }))
      return {
        map: { id: state.mapPlace.mapvxId, title: state.mapPlace.title },
        floor: floorSummary(floorKey),
        center: { lat: round(center.lat), lng: round(center.lng) },
        stores,
        ...read,
      }
    },

    // Usage of the client shown, from the portal's analytics (BigQuery, refreshed daily).
    // Each report reads a few endpoints at once; a part that fails is reported, not fatal.
    metrics: async ({ report, from, to, limit }) => {
      if (!state.analytics) {
        throw new CommandError("Nothing can be read yet: nobody is signed in to the viewer.")
      }
      const range = { from, to }
      const read = async (path, params = {}) => {
        try {
          return { ok: true, data: await state.analytics(path, { ...range, ...params }) }
        } catch (error) {
          return { ok: false, error: describe(error) }
        }
      }
      const parts =
        report === "searches"
          ? {
              topSearches: read("/ga4/top-searches", { limit }),
              emptySearches: read("/ga4/search-empty", { limit }),
              searchFunnel: read("/ga4/search-funnel"),
            }
          : report === "routes"
            ? {
                routesSummary: read("/routes/summary"),
                topRoutes: read("/ga4/routes", { limit }),
              }
            : {
                kpis: read("/ga4/kpis", { compare: "previous" }),
                timeseries: read("/ga4/timeseries"),
              }
      const names = Object.keys(parts)
      const settled = await Promise.all(Object.values(parts))
      const result = {
        report,
        client: state.account?.client ?? null,
        from: from ?? null,
        to: to ?? null,
        parts: {},
        errors: {},
      }
      names.forEach((name, index) => {
        if (settled[index].ok) result.parts[name] = settled[index].data
        else result.errors[name] = settled[index].error
      })
      if (Object.keys(result.parts).length === 0) {
        throw new CommandError(
          `No metrics could be read: ${[...new Set(Object.values(result.errors))].join(" · ")}`
        )
      }
      return result
    },

    showRoute: async ({ from, to, accessible }) => {
      requireMap()
      const origin = findPlace(from)
      const destination = findPlace(to)
      if (origin.mapvxId === destination.mapvxId)
        throw new CommandError("The origin and the destination are the same place.")
      clearMarks()
      let route
      try {
        route = await state.map.addRoute({
          initialLocation: { id: origin.mapvxId },
          finalLocation: { id: destination.mapvxId },
          preferAccessibleRoute: Boolean(accessible),
          language: state.lang,
        })
      } catch (error) {
        throw new CommandError(routeFailure(error))
      }
      if (!route) throw new CommandError(routeFailure(new Error("no route returned")))
      const steps = route.steps ?? []
      const startFloor =
        steps.find((step) => step.startInsideFloor)?.startInsideFloor ?? origin.inFloors?.[0]
      if (startFloor && state.floorLabels.has(startFloor)) await changeFloor(startFloor)
      const onFloor = steps
        .filter((step) => !step.startInsideFloor || step.startInsideFloor === currentFloor())
        .flatMap((step) => step.polyline?.pointsLatLng ?? [step.startLocation, step.endLocation])
        .filter(Boolean)
      // The SDK draws only the line: the ends say where it starts and where it goes.
      const lineEnds = (step, end) => {
        const points = (step?.polyline?.pointsLatLng ?? []).filter(Boolean)
        return end === "start"
          ? (points[0] ?? step?.startLocation)
          : (points.at(-1) ?? step?.endLocation)
      }
      const pins = [
        { kind: "start", place: origin, at: lineEnds(steps[0], "start"), floor: startFloor },
        {
          kind: "end",
          place: destination,
          at: lineEnds(steps.at(-1), "end"),
          floor: steps.at(-1)?.startInsideFloor ?? destination.inFloors?.[0],
        },
      ]
      for (const pin of pins) {
        const coordinate = pin.at ?? pin.place.position
        if (!coordinate) continue
        state.addedMarkerIds.push(
          state.map.addMarker({
            coordinate: { lat: coordinate.lat, lng: coordinate.lng },
            element: routePinElement(pin.kind, pin.place),
            // The destination's badge points at the end of the line with its square corner.
            anchor: pin.kind === "end" ? "bottom-left" : "center",
            ...(pin.floor ? { floorId: pin.floor } : { allFloors: true }),
          })
        )
      }
      frameCoordinates(
        onFloor.length ? onFloor : [origin.position, destination.position].filter(Boolean),
        MARKER_PADDING
      )
      const floorsCrossed = [
        ...new Set(steps.map((step) => step.startInsideFloor).filter(Boolean)),
      ].map((key) => floorLabel(key) || key)
      state.marks.route = {
        from: origin.mapvxId,
        to: destination.mapvxId,
        lines: steps.map((step) => ({
          floor: step.startInsideFloor ?? null,
          points: (step.polyline?.pointsLatLng ?? [step.startLocation, step.endLocation]).filter(
            Boolean
          ),
        })),
      }
      setStatus(`Route: ${origin.title} → ${destination.title}`)
      return {
        from: placeSummary(origin),
        to: placeSummary(destination),
        accessible: Boolean(accessible),
        distanceMeters: Math.round(route.length ?? 0),
        durationSeconds: Math.round(route.duration ?? 0),
        floors: floorsCrossed,
        steps: steps.slice(0, MAX_ROUTE_STEPS).map((step) => ({
          instruction: step.plainInstruction || null,
          floor: step.startInsideFloor
            ? floorLabel(step.startInsideFloor) || step.startInsideFloor
            : null,
          distanceMeters: Math.round(step.distance ?? 0),
          elevator: Boolean(step.elevatorStep),
        })),
        stepsOmitted: Math.max(0, steps.length - MAX_ROUTE_STEPS),
      }
    },

    listMaps: async () => {
      if (!state.sdk)
        throw new CommandError("Nothing can be shown yet: nobody is signed in to the viewer.")
      return { maps: state.maps.map((option) => ({ id: option.value, title: option.label })) }
    },

    showMap: async ({ map }) => {
      await openMap(map)
      return viewerState()
    },

    showPlace: async ({ place, map }) => {
      if (map) await openMap(map)
      requireMap()
      const found = findPlace(place)
      elements.placeSearch.value = ""
      selectPlace(found.mapvxId)
      return {
        selected: placeSummary(found),
        floor: floorSummary(found.inFloors?.[0] ?? currentFloor()),
      }
    },

    setFloor: async ({ floor }) => {
      requireMap()
      await changeFloor(findFloor(floor))
      const selected = state.places.find((place) => place.mapvxId === state.selectedId)
      // The selection stays, but the status line names what is on screen.
      // The header already names the floor.
      if (!selected || !isOnFloor(selected, currentFloor())) setStatus("")
      return { floor: floorSummary(currentFloor()) }
    },

    highlightPlaces: async ({ places }) => {
      requireMap()
      const found = []
      const notFound = []
      for (const reference of places) {
        try {
          found.push(findPlace(reference))
        } catch {
          notFound.push(reference)
        }
      }
      state.selectedId = null
      removePin()
      const ids = found.map((place) => place.mapvxId)
      if (ids.length) {
        state.map.setPlacesAsSelected(ids, HIGHLIGHT_FILL)
        state.marks.highlighted = ids
        state.map.addBorderToPlaces(ids, HIGHLIGHT_BORDER, HIGHLIGHT_BORDER_WIDTH)
      } else {
        state.map.clearColoredPlaces()
        state.map.clearBorderedPlaces()
      }
      markSelected({ scroll: false })
      const floorKey = currentFloor()
      const visible = found.filter((place) => isOnFloor(place, floorKey))
      frameCoordinates(
        visible.flatMap(
          (place) => outlineOf(place.mapvxId) ?? (place.position ? [place.position] : [])
        )
      )
      setStatus(
        ids.length
          ? `${visible.length} highlighted on ${floorLabel(floorKey)}${
              found.length > visible.length
                ? `, ${found.length - visible.length} on other floors`
                : ""
            }`
          : ""
      )
      return {
        highlighted: visible.map(placeSummary),
        onOtherFloors: found.filter((place) => !isOnFloor(place, floorKey)).map(placeSummary),
        notFound,
      }
    },

    addMarkers: async ({ markers, fit }) => {
      requireMap()
      const added = markers.map((marker) => {
        const floorKey = marker.floor ? findFloor(marker.floor) : null
        const id = state.map.addMarker({
          coordinate: { lat: marker.lat, lng: marker.lng },
          color: HIGHLIGHT_BORDER,
          ...(marker.label ? { text: marker.label } : {}),
          ...(floorKey ? { floorId: floorKey } : { allFloors: true }),
        })
        state.addedMarkerIds.push(id)
        state.marks.markers.push({
          lat: marker.lat,
          lng: marker.lng,
          label: marker.label ?? null,
          floor: floorKey,
        })
        return { id, floor: floorKey ? floorLabel(floorKey) : "every floor" }
      })
      // A pin and its label reach beyond its point: leave room for them at the edges.
      if (fit)
        frameCoordinates(
          markers.map((marker) => ({ lat: marker.lat, lng: marker.lng })),
          MARKER_PADDING
        )
      setStatus(
        `${state.addedMarkerIds.length} ${state.addedMarkerIds.length === 1 ? "marker" : "markers"} added`
      )
      return { added, total: state.addedMarkerIds.length }
    },

    clear: async () => {
      requireMap()
      clearMarks()
      // Only an explicit clear drops the layout preview: routes and checks keep it.
      state.layout?.clearPreview()
      renderPlaces()
      setStatus("")
      return viewerState()
    },

    searchPlaces: async ({ query, map, limit }) => {
      if (!state.sdk)
        throw new CommandError("Nothing can be shown yet: nobody is signed in to the viewer.")
      const mapId = map ?? state.mapPlace?.mapvxId
      if (!mapId)
        throw new CommandError("No map is shown. Pass `map` or use viewer_show_map first.")
      // Another map is searched without leaving the one on screen.
      const pool =
        mapId === state.mapPlace?.mapvxId
          ? state.places
          : (await state.sdk.getSubPlaces(mapId)).filter((place) => !isHidden(place))
      const needle = query.toLocaleLowerCase()
      const matches = pool
        .filter(
          (place) =>
            place.title.toLocaleLowerCase().includes(needle) ||
            categoryOf(place).toLocaleLowerCase().includes(needle) ||
            String(place.clientId ?? "").toLocaleLowerCase() === needle
        )
        .sort(byTitle)
      const shown = mapId === state.mapPlace?.mapvxId
      const title = shown
        ? state.mapPlace.title
        : (state.maps.find((option) => option.value === mapId)?.label ?? null)
      return {
        map: { id: mapId, title, shown },
        total: matches.length,
        places: matches.slice(0, Math.min(limit, MAX_TOOL_RESULTS)).map((place) => ({
          ...placeSummary(place),
          // Floor names are known only for the map on screen.
          floors: shown ? placeSummary(place).floors : (place.inFloors ?? []),
        })),
      }
    },
  }

  const layoutMode = () => {
    if (!state.layout)
      throw new CommandError("The layout needs the viewer signed in with a MapVX account.")
    return state.layout
  }

  const answer = (body) =>
    fetch("/result", {
      method: "POST",
      headers: { "content-type": "application/json", "x-viewer-key": state.key ?? "" },
      body: JSON.stringify(body),
    }).catch(() => {
      // The server is gone; it has already given up on this answer.
    })

  const runCommand = async ({ id, type, args }) => {
    const handler = Object.hasOwn(commands, type) ? commands[type] : null
    try {
      if (!handler)
        throw new CommandError(`The viewer does not know the command "${type}". Reload it.`)
      await state.ready
      const result = await handler(args ?? {})
      await answer({ id, ok: true, result })
    } catch (error) {
      const message = error instanceof CommandError ? error.message : describe(error)
      await answer({ id, ok: false, error: message })
    }
  }

  /** Reads `event: command` blocks from the server's stream and runs each one. */
  const listenForCommands = async () => {
    let delay = COMMAND_RETRY_MIN_MS
    for (;;) {
      try {
        const response = await fetch("/events", {
          headers: { "x-viewer-key": state.key ?? "" },
          cache: "no-store",
        })
        // An older server without commands, or a stale key: live control is off for this page.
        if (response.status === 403 || response.status === 404) return
        if (!response.ok || !response.body) throw new Error(`events: ${response.status}`)
        delay = COMMAND_RETRY_MIN_MS
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
        let buffer = ""
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += value
          let end
          while ((end = buffer.indexOf("\n\n")) !== -1) {
            const block = buffer.slice(0, end)
            buffer = buffer.slice(end + 2)
            const data = block
              .split("\n")
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trimStart())
              .join("\n")
            if (data) runCommand(JSON.parse(data))
          }
        }
      } catch {
        // The server restarted or went away; try again below.
      }
      await new Promise((resolve) => setTimeout(resolve, delay))
      delay = Math.min(delay * 2, COMMAND_RETRY_MAX_MS)
    }
  }

  const start = async () => {
    state.key = takeLaunchKey()
    const session = await loadSession(state.key)
    if (!session) {
      showNotice(
        "Open the viewer from Claude Code",
        "This page only works when it is opened by the MapVX plugin. Run /mapvx in Claude Code to open it."
      )
      return
    }

    // Listen even when nothing can be shown, so a command gets a clear answer instead of a timeout.
    listenForCommands()

    // Account hook (viewer/auth.js): the signed-in MapVX account. `source.sdk` answers the
    // SDK calls this file makes; null means the page shows the sign-in or a notice instead of a map.
    const source = await window.MapVXAccount.connect(session)
    if (!source) return
    setView("map")
    state.sdk = source.sdk
    state.mode = source.mode
    state.analytics = source.analytics ?? null
    state.portal = source.portal ?? null
    state.environment = session.environment || "production"
    state.layout = window.MapVXLayout.create({
      fail: (message) => {
        throw new CommandError(message)
      },
      map: () => state.map,
      mapPlace: () => state.mapPlace,
      portal: () => state.portal,
      environment: () => state.environment,
      requireMap,
      findFloor,
      floorLabel,
      currentFloor,
      changeFloor,
      frameCoordinates,
      setStatus,
    })
    state.styles = source.styles ?? null
    state.account =
      source.mode === "user"
        ? { staff: Boolean(source.isStaff), client: source.client?.name ?? null }
        : null
    state.lang = session.lang || state.lang

    setStatus("Loading maps…")
    const requested = new URLSearchParams(location.search).get("map")
    let places = []
    try {
      places = await state.sdk.getAvailablePlaces()
    } catch (error) {
      setStatus(describe(error), "error")
      if (!requested) {
        showNotice("The maps could not be loaded", describe(error))
        return
      }
    }

    const options = places
      .map((place) => ({ value: place.mapvxId, label: place.title || place.mapvxId }))
      .sort((a, b) => a.label.localeCompare(b.label))
    if (requested && !options.some((option) => option.value === requested)) {
      options.unshift({ value: requested, label: requested })
    }
    if (options.length === 0) {
      showNotice("No maps available", source.noMapsMessage)
      setStatus("")
      return
    }

    hideNotice()
    state.maps = options
    fillSelect(elements.mapSelect, options, requested ?? options[0].value)
    elements.mapSelect.addEventListener("change", () => showMap(elements.mapSelect.value))
    if (source.styleSwitch) {
      const field = document.createElement("span")
      field.className = "field map-only"
      field.append(
        source.styleSwitch({
          mapId: () => elements.mapSelect.value,
          choose: (choice) => {
            state.styleChoice = choice
            showMap(elements.mapSelect.value)
          },
        })
      )
      elements.floorSelect.closest(".field").after(field)
    }
    elements.floorSelect.addEventListener("change", () => {
      state.map?.updateFloor(elements.floorSelect.value, {
        onComplete: () => {
          renderPlaces()
          state.layout?.syncFloor()
        },
      })
    })
    elements.placeSearch.addEventListener("input", () => {
      // Typing in a collapsed card opens it: the results are what was asked for.
      if (elements.placeSearch.value.trim()) setPlacesCollapsed(false)
      renderPlaces()
    })
    elements.alertClose.addEventListener("click", () => {
      elements.alert.hidden = true
    })
    elements.statusClear.addEventListener("click", () => {
      clearMarks()
      renderPlaces()
      setStatus("")
    })
    // Escape unselects the place, unless it is closing something else or editing a field.
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)
        return
      if (document.querySelector(".popover-panel:not([hidden])")) return
      clearSelection()
    })
    elements.placesToggle.addEventListener("click", () => {
      setPlacesCollapsed(elements.places.dataset.collapsed !== "true")
    })
    setPlacesCollapsed(readPlacesCollapsed())
    elements.placeList.addEventListener("click", (event) => {
      const button = event.target.closest?.(".place")
      if (!button) return
      // The selected place again: unselect it.
      if (button.dataset.placeId === state.selectedId) clearSelection()
      else selectPlace(button.dataset.placeId)
    })
    await showMap(elements.mapSelect.value)
  }

  // Opening the viewer's address again in a tab that already shows it only changes the
  // fragment, which does not reload the page: pick the new launch key up and start over.
  window.addEventListener("hashchange", () => {
    if (!/[#&]k=[\w-]+/.test(location.hash)) return
    takeLaunchKey()
    location.reload()
  })

  start()
    .catch((error) => {
      showNotice("The viewer could not start", describe(error))
    })
    .finally(() => markReady())
})()
