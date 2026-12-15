// Layout mode of the MapVX viewer: draws a maps group's layout editor draft (spaces, walls, stairs,
// doors, route points and arcs) and its floor plans over the published map, and previews drafts
// Claude proposes. It only reads MapVX: drafts are written through the MapVX agent connector.
//
// Plain script, no build step. The plan maths and the preview's bookkeeping come from
// `vendor/layout-geometry.js` (server/layoutGeometry.ts and server/layoutPreview.ts, bundled), the
// same modules the tests check.
;(() => {
  "use strict"

  const geometry = window.MapVXLayoutGeometry
  const PREFIX = "mvx-layout"
  const SOURCE = `${PREFIX}-features`
  const PREVIEW_SOURCE = `${PREFIX}-preview`
  const PLANE_PREFIX = `${PREFIX}-plane-`
  const DEFAULT_PLANE_OPACITY = 0.6
  const MAX_PLANE_IMAGE = 1568
  const MAX_FEATURES_LISTED = 500
  const COORDINATE_DECIMALS = 1e7

  /** Door categories the editor and the backend accept (`map-editor-door.util.ts`). */
  const DOOR_CATEGORIES = new Set(["entrance", "exit", "parking_access", "vehicle_dropoff"])
  const SPACE_KINDS = new Set(["room", "corridor", "area", "column"])
  /** Kinds that may not overlap each other: common areas and columns may sit on rooms. */
  const SOLID_SPACE_KINDS = new Set(["room", "corridor"])
  /** Feature types an arc can end on: the connector refuses any other. */
  const ARC_END_TYPES = new Set(["node", "routePoint", "door", "poi"])
  const isWall = (type) => type === "wall" || type === "wallThick"
  /** Properties the connector takes on some types only (layoutTags.ts, TYPED_FIELDS). */
  const TYPED_PROPERTIES = {
    spaceKind: (type) => type === "space",
    venueOutline: (type) => type === "space",
    heightM: isWall,
    thicknessM: isWall,
    facingDeg: (type) => type === "door",
    storeId: (type) => type === "door",
    isPlace: (type) => type === "space" || type === "poi",
  }
  /** The connector stores a wall as wallThick. */
  const wireType = (type) => (type === "wall" ? "wallThick" : type)
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

  const COLORS = {
    room: "#9cc2ff",
    corridor: "#e3e6ea",
    area: "#b7e4c7",
    column: "#5f6368",
    spaceLine: "#1f6feb",
    outline: "#202124",
    wall: "#0c0c0c",
    stairs: "#7b3ff2",
    arc: "#008f5d",
    routePoint: "#008f5d",
    connector: "#7b3ff2",
    door: "#4a4a4a",
    poi: "#f29900",
    node: "#848484",
    preview: "#ff6d00",
  }

  const round = (value) => Math.round(value * COORDINATE_DECIMALS) / COORDINATE_DECIMALS

  const parseJson = (text, fallback) => {
    if (typeof text !== "string" || !text) return fallback
    try {
      return JSON.parse(text)
    } catch {
      return fallback
    }
  }

  /** The editor's `mapvx:*` / `osm:*` tags read back as fields (`map-editor-persistence.mapper.ts`). */
  const friendlyTags = (tags = {}) => {
    const keywords = {}
    const descriptions = {}
    for (const [key, value] of Object.entries(tags)) {
      if (key.startsWith("mapvx:keywords:"))
        keywords[key.slice("mapvx:keywords:".length)] = parseJson(value, [])
      if (key.startsWith("mapvx:description:"))
        descriptions[key.slice("mapvx:description:".length)] = value
    }
    const indoor = tags["osm:indoor"]
    return {
      category: tags["mapvx:category"] ?? null,
      tagLabels: parseJson(tags["mapvx:tag_labels"], []),
      keywords,
      descriptionByLanguage: descriptions,
      spaceKind: indoor && indoor !== "level" ? indoor : null,
      venueOutline: indoor === "level",
      color: tags["osm:color"] ?? tags["mapvx:color"] ?? null,
      storeId: tags["mapvx:store"] ?? null,
      facingDeg: tags["mapvx:facing"] !== undefined ? Number(tags["mapvx:facing"]) : null,
    }
  }

  const pointsOf = (feature) =>
    (Array.isArray(feature?.points) ? feature.points : [])
      .map((point) => ({ lat: Number(point.lat), lng: Number(point.lng) }))
      .filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng))

  const centroidOf = (points) =>
    points.length === 0
      ? null
      : {
          lat: round(points.reduce((sum, point) => sum + point.lat, 0) / points.length),
          lng: round(points.reduce((sum, point) => sum + point.lng, 0) / points.length),
        }

  /** One editor feature as GeoJSON for the map, or null when it cannot be drawn. */
  const toGeoJson = (feature, floorId, extra = {}) => {
    const points = pointsOf(feature)
    const type = feature.type === "route_point" ? "routePoint" : feature.type
    const tags = friendlyTags(feature.tags ?? {})
    const ring = geometry.openRing(points)
    const properties = {
      id: feature.id,
      floorId,
      type,
      kind: type,
      label: feature.alias || feature.name || "",
      spaceKind: tags.spaceKind ?? "room",
      outline: tags.venueOutline,
      connector: Boolean(feature.connectorKind),
      hidden: Boolean(feature.hidden),
      ...extra,
    }
    const coordinates = (list) => list.map((point) => [point.lng, point.lat])
    if (type === "space") {
      if (ring.length < 3) return null
      return {
        type: "Feature",
        properties: { ...properties, kind: tags.venueOutline ? "outline" : "space" },
        geometry: { type: "Polygon", coordinates: [coordinates([...ring, ring[0]])] },
      }
    }
    if (type === "wall" || type === "wallThick" || type === "stairs") {
      // A thick wall comes back as its outline; its centerline, when kept, is the line drawn.
      const centerline =
        type === "wallThick" ? parseJson(feature.tags?.["mapvx:centerline"], null) : null
      const line =
        Array.isArray(centerline) && centerline.length >= 2
          ? pointsOf({ points: centerline })
          : points
      if (line.length < 2) return null
      return {
        type: "Feature",
        properties: { ...properties, kind: type === "stairs" ? "stairs" : "wall" },
        geometry: { type: "LineString", coordinates: coordinates(line) },
      }
    }
    if (points.length === 0) return null
    return {
      type: "Feature",
      properties,
      geometry: { type: "Point", coordinates: [points[0].lng, points[0].lat] },
    }
  }

  /** An arc of the route graph as a line between its ends, through its `via` nodes. */
  const arcToGeoJson = (edge, positions, floorId, extra = {}) => {
    const stops = [edge.a, ...(Array.isArray(edge.via) ? edge.via : []), edge.b]
      .map((id) => positions.get(id))
      .filter(Boolean)
    if (stops.length < 2) return null
    return {
      type: "Feature",
      properties: { floorId, kind: "arc", oneWay: edge.direction === "one-way", ...extra },
      geometry: { type: "LineString", coordinates: stops.map((point) => [point.lng, point.lat]) },
    }
  }

  /** Where each feature's first point is, and each vertex by its own id: what arcs join. */
  const positionsOf = (features) => {
    const positions = new Map()
    for (const feature of features) {
      const points = pointsOf(feature)
      if (points.length && feature.id) positions.set(feature.id, points[0])
      for (const [index, point] of (feature.points ?? []).entries()) {
        if (point?.id && points[index]) positions.set(point.id, points[index])
      }
    }
    return positions
  }

  const emptyCollection = () => ({ type: "FeatureCollection", features: [] })

  /**
   * The layout mode. `deps` are the page's own helpers (viewer/app.js): it shares the map and the
   * signed-in reader, and reports failures with `fail(message)`.
   */
  const create = (deps) => {
    const { fail } = deps
    let layout = null
    let preview = null
    let showPlanes = true
    let planeOpacity = null
    let installedOn = null

    const ml = () => deps.map()?.map ?? null

    const requireLayout = () => {
      if (!layout) fail("No layout is shown. Use viewer_show_layout first.")
      return layout
    }

    /**
     * The layout floor drawn. The layout keeps its own floor: a draft often belongs to a map with
     * nothing published yet, whose floors the viewer's map does not have. When the viewer's floor
     * is one of the layout's (same firebase id), changing floor in the viewer follows it.
     */
    let activeFloorId = null

    const shownFloorIds = () => (layout && activeFloorId ? [activeFloorId] : [])

    const floorMatchingViewer = () => {
      const current = deps.currentFloor()
      return layout?.floors.find((floor) => floor.viewerKey && floor.viewerKey === current) ?? null
    }

    /** Makes a floor the one drawn, and moves the viewer to it when the map has it. */
    const activate = async (floor) => {
      activeFloorId = floor.id
      if (floor.viewerKey && floor.viewerKey !== deps.currentFloor())
        await deps.changeFloor(floor.viewerKey)
      install()
    }

    /** A layout floor by its id, its name, its level or the viewer floor it matches. */
    const findLayoutFloor = (reference, within = null) => {
      const current = within ?? requireLayout()
      if (reference === undefined || reference === null || reference === "") {
        const shown = current.floors.find((floor) => floor.id === activeFloorId)
        if (!shown) fail("No layout floor is drawn. Pass `floor`.")
        return shown
      }
      const text = String(reference).trim().toLocaleLowerCase()
      const direct = current.floors.find(
        (floor) =>
          floor.id === reference ||
          floor.name.toLocaleLowerCase() === text ||
          (floor.shortName ?? "").toLocaleLowerCase() === text ||
          String(floor.level) === text
      )
      if (direct) return direct
      let viewerKey = null
      try {
        viewerKey = deps.findFloor(reference)
      } catch {
        // Not a viewer floor either.
      }
      const byViewer = viewerKey && current.floors.find((floor) => floor.viewerKey === viewerKey)
      if (byViewer) return byViewer
      const names = current.floors.map((floor) => floor.name).join(", ")
      return fail(
        `The layout of ${current.group.name} has no floor "${reference}". Its floors: ${names}.`
      )
    }

    // ── Drawing ──────────────────────────────────────────────────────────────

    /** The preview shows on its own floor only. */
    const previewFilter = (condition) => [
      "all",
      condition,
      ["==", ["get", "floorId"], activeFloorId ?? ""],
    ]

    const floorFilter = () => ["in", ["get", "floorId"], ["literal", shownFloorIds()]]
    const kindFilter = (...kinds) => [
      "all",
      ["in", ["get", "kind"], ["literal", kinds]],
      floorFilter(),
    ]

    const labelFont = (map) => {
      const layers = map.getStyle()?.layers ?? []
      const symbol = layers.find((layer) => layer.type === "symbol" && layer.layout?.["text-font"])
      return symbol?.layout?.["text-font"] ?? null
    }

    /** The layers this mode draws, bottom to top, with the filter each one takes. */
    const layerSpecs = (map) => {
      const font = labelFont(map)
      const specs = [
        {
          id: `${PREFIX}-space-fill`,
          type: "fill",
          source: SOURCE,
          filter: () => kindFilter("space"),
          paint: {
            "fill-color": [
              "match",
              ["get", "spaceKind"],
              "corridor",
              COLORS.corridor,
              "area",
              COLORS.area,
              "column",
              COLORS.column,
              COLORS.room,
            ],
            "fill-opacity": 0.35,
          },
        },
        {
          id: `${PREFIX}-space-line`,
          type: "line",
          source: SOURCE,
          filter: () => kindFilter("space"),
          paint: { "line-color": COLORS.spaceLine, "line-width": 1.5 },
        },
        {
          id: `${PREFIX}-outline`,
          type: "line",
          source: SOURCE,
          filter: () => kindFilter("outline"),
          paint: { "line-color": COLORS.outline, "line-width": 2, "line-dasharray": [3, 2] },
        },
        {
          id: `${PREFIX}-wall`,
          type: "line",
          source: SOURCE,
          filter: () => kindFilter("wall"),
          paint: { "line-color": COLORS.wall, "line-width": 2.5 },
        },
        {
          id: `${PREFIX}-stairs`,
          type: "line",
          source: SOURCE,
          filter: () => kindFilter("stairs"),
          paint: { "line-color": COLORS.stairs, "line-width": 4, "line-dasharray": [1, 1] },
        },
        {
          id: `${PREFIX}-arc`,
          type: "line",
          source: SOURCE,
          filter: () => kindFilter("arc"),
          paint: { "line-color": COLORS.arc, "line-width": 2, "line-dasharray": [2, 1.5] },
        },
        {
          id: `${PREFIX}-point`,
          type: "circle",
          source: SOURCE,
          filter: () => kindFilter("routePoint", "door", "poi", "node"),
          paint: {
            "circle-radius": [
              "case",
              ["get", "connector"],
              8,
              ["==", ["get", "kind"], "routePoint"],
              6,
              5,
            ],
            "circle-color": [
              "case",
              ["get", "connector"],
              COLORS.connector,
              [
                "match",
                ["get", "kind"],
                "routePoint",
                COLORS.routePoint,
                "door",
                COLORS.door,
                "poi",
                COLORS.poi,
                COLORS.node,
              ],
            ],
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": 1.5,
          },
        },
        {
          id: `${PREFIX}-preview-fill`,
          type: "fill",
          source: PREVIEW_SOURCE,
          filter: () => previewFilter(["==", ["get", "kind"], "space"]),
          paint: { "fill-color": COLORS.preview, "fill-opacity": 0.3 },
        },
        {
          id: `${PREFIX}-preview-line`,
          type: "line",
          source: PREVIEW_SOURCE,
          filter: () => previewFilter(["!=", ["geometry-type"], "Point"]),
          paint: { "line-color": COLORS.preview, "line-width": 2.5, "line-dasharray": [2, 1] },
        },
        {
          id: `${PREFIX}-preview-point`,
          type: "circle",
          source: PREVIEW_SOURCE,
          filter: () => previewFilter(["==", ["geometry-type"], "Point"]),
          paint: {
            "circle-radius": 7,
            "circle-color": COLORS.preview,
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": 2,
          },
        },
      ]
      if (font) {
        specs.push({
          id: `${PREFIX}-label`,
          type: "symbol",
          source: SOURCE,
          filter: () => ["all", ["!=", ["get", "label"], ""], floorFilter()],
          layout: {
            "text-field": ["get", "label"],
            "text-font": font,
            "text-size": 11,
            "text-offset": [0, 1.1],
            "text-allow-overlap": false,
          },
          paint: { "text-color": "#202124", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
        })
        specs.push({
          id: `${PREFIX}-preview-label`,
          type: "symbol",
          source: PREVIEW_SOURCE,
          filter: () => previewFilter(["!=", ["get", "label"], ""]),
          layout: {
            "text-field": ["get", "label"],
            "text-font": font,
            "text-size": 12,
            "text-offset": [0, 1.2],
            "text-allow-overlap": true,
          },
          paint: { "text-color": "#b34700", "text-halo-color": "#ffffff", "text-halo-width": 2 },
        })
      }
      return specs
    }

    const layoutCollection = () => {
      if (!layout) return emptyCollection()
      const features = []
      for (const floor of layout.floors) {
        for (const feature of floor.features) {
          const drawn = toGeoJson(feature, floor.id)
          if (drawn) features.push(drawn)
        }
        const positions = positionsOf(floor.features)
        for (const edge of floor.edges) {
          const drawn = arcToGeoJson(edge, positions, floor.id)
          if (drawn) features.push(drawn)
        }
      }
      return { type: "FeatureCollection", features }
    }

    const previewCollection = () => {
      if (!preview) return emptyCollection()
      const features = preview.features
        .map((feature) =>
          toGeoJson(feature, preview.floorId, {
            label: feature.name || feature.alias || "",
            // A draft carries these as fields, not as the editor's tags.
            spaceKind: feature.spaceKind ?? "room",
            connector: Boolean(feature.connectorKind),
          })
        )
        .filter(Boolean)
      const floor = layout?.floors.find((candidate) => candidate.id === preview.floorId)
      const positions = positionsOf([...(floor?.features ?? []), ...preview.features])
      for (const edge of preview.edges) {
        const drawn = arcToGeoJson(edge, positions, preview.floorId)
        if (drawn) features.push(drawn)
      }
      return { type: "FeatureCollection", features }
    }

    const planeLayerId = (floor) => `${PLANE_PREFIX}${floor.id}`

    const removeAll = (map) => {
      if (!map) return
      for (const layer of map.getStyle()?.layers ?? []) {
        if (layer.id.startsWith(PREFIX)) map.removeLayer(layer.id)
      }
      for (const id of Object.keys(map.getStyle()?.sources ?? {})) {
        if (id.startsWith(PREFIX)) map.removeSource(id)
      }
    }

    /** What each plan layer was drawn from, to redraw it when the plan moves or is re-signed. */
    const drawnPlanes = new Map()
    let styleListener = null

    const detach = () => {
      if (installedOn && styleListener) installedOn.off("styledata", styleListener)
      installedOn = null
      styleListener = null
      drawnPlanes.clear()
    }

    /** Adds every source and layer, or brings them up to date. Safe to call again. */
    const install = () => {
      const map = ml()
      if (!map || !layout) return
      if (installedOn !== map) {
        detach()
        installedOn = map
        // A style change drops what this mode added: put it back.
        styleListener = () => {
          if (layout && map === ml() && !map.getLayer(`${PREFIX}-point`)) install()
        }
        map.on("styledata", styleListener)
      }
      try {
        draw(map)
      } catch (error) {
        // A style still loading refuses new sources: try again once the map settles.
        if (!map.isStyleLoaded()) map.once("idle", install)
        else throw error
      }
    }

    const draw = (map) => {
      const shown = new Set(shownFloorIds())
      const wanted = new Set()
      for (const floor of layout.floors) {
        const id = planeLayerId(floor)
        const corners = floor.plane
          ? geometry.planeCorners(
              floor.plane.transform,
              floor.plane.imageHeight / Math.max(1, floor.plane.imageWidth)
            )
          : null
        if (!corners || !floor.planeUrl) continue
        wanted.add(id)
        const drawnFrom = JSON.stringify([floor.planeUrl, corners])
        if (map.getSource(id) && drawnPlanes.get(id) !== drawnFrom) {
          if (map.getLayer(id)) map.removeLayer(id)
          map.removeSource(id)
        }
        if (!map.getSource(id))
          map.addSource(id, { type: "image", url: floor.planeUrl, coordinates: corners })
        drawnPlanes.set(id, drawnFrom)
        // Under the draft's own layers, which are added after.
        if (!map.getLayer(id))
          map.addLayer(
            { id, type: "raster", source: id, paint: { "raster-fade-duration": 0 } },
            map.getLayer(`${PREFIX}-space-fill`) ? `${PREFIX}-space-fill` : undefined
          )
        map.setPaintProperty(
          id,
          "raster-opacity",
          planeOpacity ?? floor.planeOpacity ?? DEFAULT_PLANE_OPACITY
        )
        map.setLayoutProperty(
          id,
          "visibility",
          showPlanes && shown.has(floor.id) ? "visible" : "none"
        )
      }
      // Plans of floors or groups no longer shown.
      for (const layer of map.getStyle()?.layers ?? []) {
        if (layer.id.startsWith(PLANE_PREFIX) && !wanted.has(layer.id)) map.removeLayer(layer.id)
      }
      for (const id of Object.keys(map.getStyle()?.sources ?? {})) {
        if (id.startsWith(PLANE_PREFIX) && !wanted.has(id)) {
          map.removeSource(id)
          drawnPlanes.delete(id)
        }
      }
      if (!map.getSource(SOURCE))
        map.addSource(SOURCE, { type: "geojson", data: layoutCollection() })
      else map.getSource(SOURCE).setData(layoutCollection())
      if (!map.getSource(PREVIEW_SOURCE))
        map.addSource(PREVIEW_SOURCE, { type: "geojson", data: previewCollection() })
      else map.getSource(PREVIEW_SOURCE).setData(previewCollection())
      for (const spec of layerSpecs(map)) {
        const { filter, ...layer } = spec
        if (!map.getLayer(spec.id)) map.addLayer({ ...layer, filter: filter() })
        else map.setFilter(spec.id, filter())
      }
    }

    // ── Loading ──────────────────────────────────────────────────────────────

    const listOf = (value) =>
      Array.isArray(value)
        ? value
        : Array.isArray(value?.rows)
          ? value.rows
          : Array.isArray(value?.floors)
            ? value.floors
            : []

    /**
     * The viewer floor a layout floor is: the map's floor with the same firebase id. Only that: a
     * level or a name would also match a floor of another map and draw this layout on it.
     */
    const viewerKeyOf = (floor) => {
      if (!floor.firebaseId) return null
      const inner = deps.mapPlace()?.innerFloors ?? []
      return inner.find((candidate) => candidate.key === floor.firebaseId)?.key ?? null
    }

    /** Reads the image's pixel size when the API did not send it. */
    const imageSize = (url) =>
      new Promise((resolve) => {
        const image = new Image()
        image.crossOrigin = "anonymous"
        image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
        image.onerror = () => resolve(null)
        image.src = url
      })

    const load = async (groupId) => {
      const portal = deps.portal()
      if (!portal) fail("The layout needs the viewer signed in with a MapVX account.")
      const id = encodeURIComponent(groupId)
      const [group, features] = await Promise.all([
        portal(`/maps-groups/${id}`),
        portal(`/maps-groups/${id}/features`),
      ])
      if (!group)
        fail(
          `No maps group ${groupId} in this environment (${deps.environment()}). Take the group id from the connector's map_get.`
        )
      let floors = listOf(group.floors)
      if (floors.length === 0) floors = listOf(await portal(`/maps-groups/${id}/floors`))
      const snapshots = listOf(features)
      const loaded = []
      for (const floor of floors.sort(
        (a, b) => Number(a.index ?? a.level) - Number(b.index ?? b.level)
      )) {
        const snapshot = snapshots.find((candidate) => candidate.floorId === floor.id) ?? {}
        const transform = geometry.readPlaneTransform(floor.plane)
        const planeUrl = typeof floor.planeImageUrl === "string" ? floor.planeImageUrl.trim() : ""
        let width = Number(floor.planeImageWidth) || 0
        let height = Number(floor.planeImageHeight) || 0
        if (transform && planeUrl && (!width || !height)) {
          const size = await imageSize(planeUrl)
          width = size?.width ?? 0
          height = size?.height ?? 0
        }
        loaded.push({
          id: floor.id,
          name: floor.name ?? String(floor.level),
          shortName: floor.shortName ?? null,
          level: floor.level,
          firebaseId: floor.firebaseId ?? null,
          defaultFloor: Boolean(floor.defaultFloor ?? floor.isDefault),
          viewerKey: null,
          revision: snapshot.revision ?? null,
          features: Array.isArray(snapshot.features) ? snapshot.features : [],
          edges: Array.isArray(snapshot.edges) ? snapshot.edges : [],
          planeUrl: planeUrl || null,
          planeOpacity: Number.isFinite(Number(floor.plane?.opacity))
            ? Number(floor.plane.opacity)
            : null,
          plane:
            transform && width && height
              ? { transform, imageWidth: width, imageHeight: height }
              : null,
        })
      }
      for (const floor of loaded) floor.viewerKey = viewerKeyOf(floor)
      return { group: { id: group.id ?? groupId, name: group.name ?? groupId }, floors: loaded }
    }

    const countsOf = (floor) => {
      const counts = {}
      for (const feature of floor.features) {
        const kind = feature.connectorKind
          ? `${feature.type}:${feature.connectorKind}`
          : feature.type
        counts[kind] = (counts[kind] ?? 0) + 1
      }
      return counts
    }

    const floorSummary = (floor) => ({
      floorId: floor.id,
      name: floor.name,
      level: floor.level,
      viewerFloor: floor.viewerKey ? deps.floorLabel(floor.viewerKey) || floor.viewerKey : null,
      revision: floor.revision,
      features: floor.features.length,
      byType: countsOf(floor),
      arcs: floor.edges.length,
      plane: floor.plane
        ? {
            imageWidth: floor.plane.imageWidth,
            imageHeight: floor.plane.imageHeight,
            widthMeters: round(floor.plane.transform.widthMeters),
            rotationDeg: floor.plane.transform.rotationDeg,
          }
        : floor.planeUrl
          ? "uploaded, not placed"
          : null,
    })

    const coordinatesOfFloor = (floor) => {
      const points = floor.features.flatMap(pointsOf)
      if (points.length) return points
      if (!floor.plane) return []
      return geometry
        .planeCorners(floor.plane.transform, floor.plane.imageHeight / floor.plane.imageWidth)
        .map(([lng, lat]) => ({ lat, lng }))
    }

    const bboxCorners = (points) => {
      if (points.length < 2) return points
      const lats = points.map((point) => point.lat)
      const lngs = points.map((point) => point.lng)
      return [
        { lat: Math.min(...lats), lng: Math.min(...lngs) },
        { lat: Math.max(...lats), lng: Math.max(...lngs) },
      ]
    }

    // ── Commands ─────────────────────────────────────────────────────────────

    const show = async ({ group, floor, plane, opacity, fit = true }) => {
      deps.requireMap()
      const groupId = group ?? layout?.group.id
      if (!groupId) fail("Pass `group`: the maps group id from the connector's map_get.")
      const loaded = await load(groupId)
      if (!loaded.floors.length) fail(`The maps group ${loaded.group.name} has no floors.`)
      // Everything is checked against what was read before it replaces what is drawn.
      const current = deps.currentFloor()
      const target =
        floor !== undefined
          ? findLayoutFloor(floor, loaded)
          : (loaded.floors.find((candidate) => candidate.id === activeFloorId) ??
            loaded.floors.find(
              (candidate) => candidate.viewerKey && candidate.viewerKey === current
            ) ??
            loaded.floors.find((candidate) => candidate.defaultFloor) ??
            loaded.floors[0])
      if (preview) {
        // What was saved since the last read is drawn as draft now, not as a proposal.
        const { floorId } = preview
        const before = layout?.floors.find((candidate) => candidate.id === floorId)
        const after = loaded.floors.find((candidate) => candidate.id === floorId)
        preview = before && after ? geometry.dropSaved(preview, before, after) : null
      }
      layout = loaded
      if (plane !== undefined) showPlanes = plane
      if (opacity !== undefined) planeOpacity = opacity
      // The layout may lie outside the area the map on screen keeps the camera in.
      ml()?.setMaxBounds(null)
      await activate(target)
      if (fit) deps.frameCoordinates(bboxCorners(coordinatesOfFloor(target)))
      deps.setStatus(`Layout draft of ${layout.group.name}: ${target.name}`)
      const title = deps.mapPlace()?.title ?? "the map"
      return {
        group: layout.group,
        environment: deps.environment(),
        map: deps.mapPlace() ? { id: deps.mapPlace().mapvxId, title: deps.mapPlace().title } : null,
        layoutFloor: target.name,
        floors: layout.floors.map(floorSummary),
        ...(target.viewerKey
          ? {}
          : {
              note: `${target.name} is not a floor of ${title}: it is drawn at its own position over the floor on screen. Choose layout floors with \`floor\`.`,
            }),
        reminder:
          "This is the saved editor draft, not what visitors see. Pass each floor's revision to the connector's layout writes.",
      }
    }

    const listFeatures = ({
      floor,
      types,
      near,
      geometry: mode = "none",
      offset = 0,
      limit = 200,
    }) => {
      const target = findLayoutFloor(floor)
      const wanted = types?.length ? new Set(types) : null
      const plane = target.plane
      if (mode === "pixels" && !plane)
        fail(`The floor ${target.name} has no floor plan placed: ask for latlng.`)
      const selected = target.features.filter((feature) => {
        if (wanted && !wanted.has(feature.type)) return false
        if (!near) return true
        const centroid = centroidOf(pointsOf(feature))
        if (!centroid) return false
        const { east, north } = geometry.metersFrom(near, centroid)
        return Math.hypot(east, north) <= (near.radiusMeters ?? 25)
      })
      const page = selected.slice(offset, offset + Math.min(limit, MAX_FEATURES_LISTED))
      return {
        group: layout.group,
        floor: { floorId: target.id, name: target.name, revision: target.revision },
        total: selected.length,
        offset,
        returned: page.length,
        features: page.map((feature) => {
          const points = pointsOf(feature)
          const tags = friendlyTags(feature.tags ?? {})
          const summary = {
            id: feature.id,
            type: feature.type,
            name: feature.name ?? null,
            alias: feature.alias ?? null,
            ...(feature.type === "space"
              ? { spaceKind: tags.spaceKind, venueOutline: tags.venueOutline }
              : {}),
            ...(feature.connectorKind
              ? {
                  connectorKind: feature.connectorKind,
                  connectorDirection: feature.connectorDirection ?? null,
                  connectorLevels: feature.connectorLevels ?? [],
                }
              : {}),
            placeId: feature.placeId ?? null,
            category: tags.category,
            tagLabels: tags.tagLabels,
            keywords: tags.keywords,
            hidden: Boolean(feature.hidden),
            locked: Boolean(feature.locked),
            centroid: centroidOf(points),
          }
          if (feature.type === "space" && points.length >= 3)
            summary.areaSquareMeters =
              Math.round(geometry.ringAreaSquareMeters(geometry.openRing(points)) * 10) / 10
          if (mode === "latlng")
            summary.points = points.map((point) => ({
              lat: round(point.lat),
              lng: round(point.lng),
            }))
          if (mode === "pixels")
            summary.pixels = points.map((point) => {
              const pixel = geometry.latLngToPixel(plane, point)
              return [Math.round(pixel.x), Math.round(pixel.y)]
            })
          return summary
        }),
      }
    }

    /** Draws a light grid with pixel labels over a picture, so positions can be read off it. */
    const drawGrid = (context, width, height, frame) => {
      const imageSpan = Math.max(width, height) / frame.scale
      const steps = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000]
      const step = steps.find((candidate) => imageSpan / candidate <= 12) ?? 10000
      context.save()
      context.lineWidth = 1
      context.font = "11px sans-serif"
      context.textBaseline = "top"
      const label = (text, x, y) => {
        context.fillStyle = "rgba(255,255,255,0.85)"
        const metrics = context.measureText(text)
        context.fillRect(x, y, metrics.width + 4, 13)
        context.fillStyle = "#c5221f"
        context.fillText(text, x + 2, y + 1)
      }
      context.strokeStyle = "rgba(197,34,31,0.45)"
      const firstX = Math.ceil(frame.x / step) * step
      for (let x = firstX; (x - frame.x) * frame.scale <= width; x += step) {
        const px = Math.round((x - frame.x) * frame.scale) + 0.5
        context.beginPath()
        context.moveTo(px, 0)
        context.lineTo(px, height)
        context.stroke()
        label(String(x), px + 1, 1)
      }
      const firstY = Math.ceil(frame.y / step) * step
      for (let y = firstY; (y - frame.y) * frame.scale <= height; y += step) {
        const py = Math.round((y - frame.y) * frame.scale) + 0.5
        context.beginPath()
        context.moveTo(0, py)
        context.lineTo(width, py)
        context.stroke()
        label(String(y), 1, py + 1)
      }
      context.restore()
    }

    const toJpeg = (canvas, quality = 0.85) => {
      const url = canvas.toDataURL("image/jpeg", quality)
      return url.slice(url.indexOf(",") + 1)
    }

    const planeImage = async ({ floor, region, maxSize = MAX_PLANE_IMAGE, grid = true }) => {
      const target = findLayoutFloor(floor)
      if (!target.planeUrl) fail(`The floor ${target.name} has no floor plan uploaded.`)
      let blob
      try {
        const response = await fetch(target.planeUrl, { credentials: "omit", mode: "cors" })
        if (!response.ok) throw new Error(`answered ${response.status}`)
        blob = await response.blob()
      } catch (error) {
        fail(
          `The floor plan of ${target.name} could not be read (${error.message}). Its signed address may have expired: call viewer_show_layout again.`
        )
      }
      const bitmap = await createImageBitmap(blob)
      // Plan pixels are the ones the plan's placement is measured in (the API's pixel size), so
      // the grid, the regions, viewer_layout_features and the preview all agree even when the
      // image served is a resized copy. `unit` is image pixels per plan pixel.
      const unit = target.plane ? bitmap.width / target.plane.imageWidth : 1
      const fullWidth = Math.round(bitmap.width / unit)
      const fullHeight = Math.round(bitmap.height / unit)
      const crop = {
        x: Math.max(0, Math.floor(region?.x ?? 0)),
        y: Math.max(0, Math.floor(region?.y ?? 0)),
      }
      crop.width = Math.min(fullWidth - crop.x, Math.floor(region?.width ?? fullWidth))
      crop.height = Math.min(fullHeight - crop.y, Math.floor(region?.height ?? fullHeight))
      if (crop.width <= 0 || crop.height <= 0)
        fail(`The region is outside the plan (${fullWidth}×${fullHeight} pixels).`)
      const scale = Math.min(1, maxSize / Math.max(crop.width * unit, crop.height * unit)) * unit
      const canvas = document.createElement("canvas")
      canvas.width = Math.max(1, Math.round(crop.width * scale))
      canvas.height = Math.max(1, Math.round(crop.height * scale))
      const context = canvas.getContext("2d")
      context.fillStyle = "#ffffff"
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(
        bitmap,
        crop.x * unit,
        crop.y * unit,
        crop.width * unit,
        crop.height * unit,
        0,
        0,
        canvas.width,
        canvas.height
      )
      bitmap.close?.()
      const frame = { x: crop.x, y: crop.y, scale: Math.round(scale * 1e6) / 1e6 }
      if (grid) drawGrid(context, canvas.width, canvas.height, frame)
      return {
        floor: { floorId: target.id, name: target.name, revision: target.revision },
        image: {
          data: toJpeg(canvas),
          mimeType: "image/jpeg",
          width: canvas.width,
          height: canvas.height,
        },
        plan: { width: fullWidth, height: fullHeight, placed: Boolean(target.plane) },
        ...(target.plane &&
        Math.abs(fullHeight - target.plane.imageHeight) > target.plane.imageHeight * 0.01
          ? {
              warning:
                "The image served is not the shape the plan was placed with: re-upload or re-position the plan in the portal before tracing.",
            }
          : {}),
        region: crop,
        frame,
        grid,
      }
    }

    /**
     * Resolves `#n` (feature n of this call's `features`) or an id of the floor or of the preview.
     * `byInput` maps an input position to the id it got; a feature that was refused has none.
     */
    const resolveEnd = (reference, byInput, proposed, floor) => {
      const text = String(reference)
      if (/^#\d+$/.test(text)) {
        const id = byInput.get(Number(text.slice(1)))
        if (!id)
          fail(
            `An arc points at ${text}, but feature ${text.slice(1)} of this call was refused or does not exist.`
          )
        return id
      }
      if (proposed.some((feature) => feature.id === text)) return text
      if (floor.features.some((feature) => feature.id === text)) return text
      return fail(
        `An arc points at "${text}", which is neither in this preview nor on ${floor.name}.`
      )
    }

    /** Fields of a feature in the connector's layout_features_upsert (ADR-0032). */
    const FEATURE_FIELDS = [
      "name",
      "alias",
      "nameByLanguage",
      "iconName",
      "description",
      "placeId",
      "bearingDeg",
      "connectorKind",
      "connectorDirection",
      "connectorGroup",
      "hidden",
    ]
    /** What the connector takes inside `properties`. */
    const PROPERTY_FIELDS = [
      "category",
      "tagLabels",
      "keywords",
      "descriptionByLanguage",
      "zoneDescriptionByLanguage",
      "storeHours",
      "spaceKind",
      "venueOutline",
      "isPlace",
      "color",
      "heightM",
      "thicknessM",
      "facingDeg",
      "storeId",
    ]

    /**
     * The item to send to layout_features_upsert: no id for a new feature (the connector gives
     * it one), the editor's properties inside `properties`, points as lat/lng.
     */
    const upsertItem = (draft) => {
      const item = {
        ...(draft.existing ? { id: draft.id } : {}),
        type: draft.type,
        points: draft.points,
      }
      for (const field of FEATURE_FIELDS) if (draft[field] !== undefined) item[field] = draft[field]
      if (draft.connectorLevels) item.connectorLevels = draft.connectorLevels
      const properties = {}
      for (const field of PROPERTY_FIELDS)
        if (draft[field] !== undefined) properties[field] = draft[field]
      if (Object.keys(properties).length) item.properties = properties
      return item
    }

    const previewDraft = async ({
      floor,
      frame,
      features = [],
      edges = [],
      keep = false,
      fit = true,
    }) => {
      deps.requireMap()
      const target = findLayoutFloor(floor)
      if (target.id !== activeFloorId) await activate(target)
      const imageFrame = frame ?? { x: 0, y: 0, scale: 1 }
      const errors = []
      const warnings = []
      const proposed = []
      /** The input position of each proposed feature, for the warnings. */
      const inputIndex = []
      const kept = keep && preview?.floorId === target.id ? preview.features : []
      const existingIds = new Set(target.features.map((feature) => feature.id))
      const seenIds = new Set()
      const outline = target.features.find(
        (feature) => feature.type === "space" && friendlyTags(feature.tags).venueOutline
      )
      const outlineRing = outline ? geometry.openRing(pointsOf(outline)) : null

      features.forEach((input, index) => {
        const problem = (message) => errors.push({ index, message })
        const type = input.type === "route_point" ? "routePoint" : input.type
        let points = []
        if (Array.isArray(input.pixels) && input.pixels.length) {
          if (!target.plane)
            return problem(`${target.name} has no floor plan placed: give points as lat/lng.`)
          for (const [x, y] of input.pixels) {
            const pixel = geometry.framePixelToImage(imageFrame, x, y)
            if (
              pixel.x < 0 ||
              pixel.y < 0 ||
              pixel.x > target.plane.imageWidth ||
              pixel.y > target.plane.imageHeight
            )
              warnings.push({
                index,
                message: `Pixel ${Math.round(pixel.x)},${Math.round(pixel.y)} is outside the plan.`,
              })
            const point = geometry.pixelToLatLng(target.plane, pixel.x, pixel.y)
            points.push({ lat: round(point.lat), lng: round(point.lng) })
          }
        } else if (Array.isArray(input.points)) {
          points = input.points.map((point) => ({ lat: round(point.lat), lng: round(point.lng) }))
        }
        if (type === "space") points = geometry.openRing(points)
        const minimum = geometry.MIN_POINTS[type]
        if (minimum === undefined) return problem(`Unknown type "${input.type}".`)
        if (points.length < minimum)
          return problem(`A ${type} needs at least ${minimum} points; it has ${points.length}.`)
        if (geometry.isSinglePoint(type) && points.length !== 1)
          return problem(`A ${type} is one point; it has ${points.length}.`)
        if (input.connectorKind && type !== "routePoint" && type !== "stairs")
          return problem("Only a routePoint or stairs can be a connector.")
        if (input.connectorKind === "elevator" && type !== "routePoint")
          return problem("An elevator is a routePoint.")
        const misplaced = Object.entries(TYPED_PROPERTIES)
          .filter(([field, fits]) => input[field] !== undefined && !fits(type))
          .map(([field]) => field)
        if (misplaced.length) return problem(`A ${type} cannot carry ${misplaced.join(", ")}.`)
        if (input.id !== undefined) {
          const current = target.features.find((feature) => feature.id === input.id)
          if (current && wireType(current.type) !== wireType(type))
            return problem(
              `${input.id} is a ${current.type}: remove it and create a ${type} instead.`
            )
          if (seenIds.has(input.id)) return problem(`id ${input.id} appears twice in this call.`)
          seenIds.add(input.id)
        }
        if (input.spaceKind && !SPACE_KINDS.has(input.spaceKind))
          return problem(`spaceKind must be one of ${[...SPACE_KINDS].join(", ")}.`)
        if (type === "space") {
          const area = geometry.ringAreaSquareMeters(points)
          if (area < 0.5)
            return problem(`The space is too small (${area.toFixed(2)} m²): check its points.`)
        }
        // A door's store is a place: `storeOf` names the store's space (#k of this call or a space
        // of the floor) and the door takes the place that space is linked to.
        let storeId = input.storeId
        if (input.storeOf !== undefined) {
          if (type !== "door") return problem("Only a door has storeOf.")
          const reference = String(input.storeOf)
          const space = /^#\d+$/.test(reference)
            ? features[Number(reference.slice(1))]
            : (target.features.find((feature) => feature.id === reference) ??
              kept.find((feature) => feature.id === reference))
          if (!space || space.type !== "space")
            return problem(`storeOf ${reference} is not a space of this call or of ${target.name}.`)
          if (!space.placeId)
            return problem(
              `storeOf ${reference}: that space is not a place yet. Create the place (place_create) and give the space its placeId.`
            )
          if (storeId && storeId !== space.placeId)
            return problem("storeId and storeOf point at different places.")
          storeId = space.placeId
        }
        if (type === "door" && input.category) {
          if (!DOOR_CATEGORIES.has(input.category))
            return problem(`A door's category is one of ${[...DOOR_CATEGORIES].join(", ")}.`)
          if (!storeId)
            return problem(
              `An ${input.category} door needs its store: storeOf (the store's space) or storeId.`
            )
        }
        if (
          (type === "wall" || type === "wallThick") &&
          input.heightM !== undefined &&
          (input.heightM < 0.1 || input.heightM > 50)
        )
          return problem("A wall's height is between 0.1 and 50 m.")
        if (
          (type === "wall" || type === "wallThick") &&
          input.thicknessM !== undefined &&
          input.thicknessM < 0.05
        )
          return problem("A wall is at least 0.05 m thick.")
        let id = input.id
        if (id !== undefined) {
          if (!UUID.test(id))
            return problem(`id "${id}" is not a uuid: leave it out for a new feature.`)
          if (!existingIds.has(id) && !kept.some((feature) => feature.id === id))
            warnings.push({
              index,
              message: `No feature ${id} on ${target.name}: it would be created.`,
            })
        } else {
          id = crypto.randomUUID()
        }
        let connectorLevels
        if (Array.isArray(input.connectorLevels)) {
          try {
            connectorLevels = input.connectorLevels.map(
              (reference) => findLayoutFloor(reference).id
            )
          } catch (error) {
            return problem(error.message)
          }
        }
        if (outlineRing && type !== "space") {
          const outside = points.filter((point) => !geometry.pointInRing(point, outlineRing))
          if (outside.length)
            warnings.push({
              index,
              message: `${outside.length} point(s) fall outside the floor's outline.`,
            })
        }
        const draft = { id, type, points }
        for (const field of [...FEATURE_FIELDS, ...PROPERTY_FIELDS]) {
          if (input[field] !== undefined) draft[field] = input[field]
        }
        if (connectorLevels) draft.connectorLevels = connectorLevels
        if (storeId) draft.storeId = storeId
        draft.existing = existingIds.has(id)
        proposed.push(draft)
        inputIndex.push(index)
      })

      // Rooms and corridors may not overlap each other: on the floor, or within the preview.
      const solid = (feature) =>
        feature.type === "space" &&
        !feature.venueOutline &&
        SOLID_SPACE_KINDS.has(feature.spaceKind ?? "room")
      const replaced = new Set(proposed.map((feature) => feature.id))
      const others = target.features.filter((feature) => {
        if (feature.type !== "space" || replaced.has(feature.id)) return false
        const tags = friendlyTags(feature.tags)
        return !tags.venueOutline && SOLID_SPACE_KINDS.has(tags.spaceKind ?? "room")
      })
      proposed.forEach((feature, position) => {
        if (!solid(feature)) return
        const index = inputIndex[position]
        for (const other of others) {
          if (geometry.ringsOverlap(feature.points, geometry.openRing(pointsOf(other))))
            warnings.push({
              index,
              message: `Overlaps ${other.name || other.alias || "a space"} (${other.id}).`,
            })
        }
        proposed.slice(position + 1).forEach((next, offset) => {
          if (solid(next) && geometry.ringsOverlap(feature.points, next.points))
            warnings.push({
              index,
              message: `Overlaps feature #${inputIndex[position + 1 + offset]} of this preview.`,
            })
        })
      })

      const all = [...kept.filter((feature) => !replaced.has(feature.id)), ...proposed]
      const byInput = new Map(
        proposed.map((feature, position) => [inputIndex[position], feature.id])
      )
      const arcs = []
      for (const edge of edges) {
        try {
          const a = resolveEnd(edge.a, byInput, all, target)
          const b = resolveEnd(edge.b, byInput, all, target)
          if (a === b) fail("An arc needs two different ends.")
          for (const [reference, end] of [
            [edge.a, a],
            [edge.b, b],
          ]) {
            const feature =
              all.find((candidate) => candidate.id === end) ??
              target.features.find((candidate) => candidate.id === end)
            if (feature && !ARC_END_TYPES.has(feature.type))
              fail(
                `${reference} is a ${feature.type}: only route points, doors, POIs and nodes join the route graph.`
              )
          }
          arcs.push({
            a,
            b,
            via: [],
            direction: edge.direction ?? "two-ways",
            autoMessages: edge.autoMessages ?? true,
            reverseArc: false,
            reducedMobility: edge.reducedMobility ?? false,
            rampAccess: edge.rampAccess ?? false,
            forward: { icon: null, text: {} },
            backward: { icon: null, text: {} },
          })
        } catch (error) {
          errors.push({ edge: `${edge.a}→${edge.b}`, message: error.message })
        }
      }
      preview = {
        floorId: target.id,
        features: all,
        edges: [...(keep && preview?.floorId === target.id ? preview.edges : []), ...arcs].filter(
          (edge, index, list) =>
            list.findIndex(
              (other) =>
                (other.a === edge.a && other.b === edge.b) ||
                (other.a === edge.b && other.b === edge.a)
            ) === index
        ),
      }
      install()
      if (fit) {
        const coordinates = proposed.flatMap((feature) => feature.points)
        if (coordinates.length) deps.frameCoordinates(bboxCorners(coordinates))
      }
      deps.setStatus(
        `Preview: ${all.length} proposed ${all.length === 1 ? "feature" : "features"} (not saved)`
      )
      // New features have no id until the connector creates them: an arc that ends on one names
      // it as #k, its position in `features` (and in layout_features_upsert's answer).
      const position = new Map(preview.features.map((feature, index) => [feature.id, index]))
      const endOf = (id) => {
        const index = position.get(id)
        return index !== undefined && !preview.features[index].existing ? `#${index}` : id
      }
      const edgesOut = preview.edges.map((edge) => ({
        a: endOf(edge.a),
        b: endOf(edge.b),
        direction: edge.direction,
        reducedMobility: edge.reducedMobility,
        rampAccess: edge.rampAccess,
        autoMessages: edge.autoMessages,
      }))
      const waiting = edgesOut.some((edge) => edge.a.startsWith("#") || edge.b.startsWith("#"))
      return {
        group: layout.group,
        floor: { floorId: target.id, name: target.name, revision: target.revision },
        written: false,
        features: preview.features.map(upsertItem),
        edges: edgesOut,
        errors,
        warnings,
        note:
          "Nothing was saved: this is drawn in orange in the viewer only. Show the person; on a yes, send `features` as they are to layout_features_upsert {group, floor, revision}" +
          (edgesOut.length
            ? waiting
              ? ", then `edges` to layout_edges_upsert with the revision it answers, replacing each #k with the id of feature k in its answer."
              : ", then `edges` to layout_edges_upsert with the revision it answers."
            : "."),
      }
    }

    /** A picture of the map as the viewer draws it now: layout, plan and preview included. */
    const capture = async ({ maxSize = 1280 }) => {
      deps.requireMap()
      const map = ml()
      const source = await new Promise((resolve) => {
        // The drawing buffer is only readable during the frame that draws it.
        const onRender = () => {
          clearTimeout(timer)
          try {
            resolve(map.getCanvas().toDataURL("image/png"))
          } catch {
            resolve(null)
          }
        }
        // A page that draws no frames (a hidden pane) never renders.
        const timer = setTimeout(() => {
          map.off("render", onRender)
          resolve(undefined)
        }, 5000)
        map.once("render", onRender)
        map.triggerRepaint()
      })
      if (source === undefined)
        fail("The map drew no frame: bring the viewer to the front and try again.")
      if (!source)
        fail("The map could not be captured: a layer from another site blocks reading it.")
      const image = new Image()
      await new Promise((resolve, reject) => {
        image.onload = resolve
        image.onerror = reject
        image.src = source
      })
      const scale = Math.min(1, maxSize / Math.max(image.width, image.height))
      const canvas = document.createElement("canvas")
      canvas.width = Math.round(image.width * scale)
      canvas.height = Math.round(image.height * scale)
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height)
      return {
        floor: deps.floorLabel(deps.currentFloor()) || null,
        layout: layout ? layout.group : null,
        preview: preview ? preview.features.length : 0,
        image: {
          data: toJpeg(canvas),
          mimeType: "image/jpeg",
          width: canvas.width,
          height: canvas.height,
        },
      }
    }

    const hide = () => {
      removeAll(ml())
      drawnPlanes.clear()
      const had = Boolean(layout)
      layout = null
      preview = null
      activeFloorId = null
      return { hidden: had }
    }

    /** The longest side of the plan sent to the inline map, in pixels. */
    const INLINE_PLANE_SIZE = 1600

    /**
     * What viewer_inline_map adds for the layout drawn now: the floor, what to frame (the preview,
     * else the floor's features) and its plan as a picture, since the inline map reaches no
     * network. The layout's own layers travel in the map's style.
     */
    const inlineSnapshot = async () => {
      const floor = layout?.floors.find((candidate) => candidate.id === activeFloorId)
      if (!floor) return null
      const previewed = preview?.floorId === floor.id ? preview.features : []
      const points = previewed.length
        ? previewed.flatMap((feature) => feature.points)
        : floor.features.flatMap(pointsOf)
      const focus = points.length
        ? [
            [Math.min(...points.map((p) => p.lng)), Math.min(...points.map((p) => p.lat))],
            [Math.max(...points.map((p) => p.lng)), Math.max(...points.map((p) => p.lat))],
          ]
        : null
      let plane = null
      let planeProblem = null
      const corners = floor.plane
        ? geometry.planeCorners(
            floor.plane.transform,
            floor.plane.imageHeight / Math.max(1, floor.plane.imageWidth)
          )
        : null
      if (showPlanes && corners && floor.planeUrl) {
        try {
          const response = await fetch(floor.planeUrl, { credentials: "omit", mode: "cors" })
          if (!response.ok) throw new Error(`answered ${response.status}`)
          const bitmap = await createImageBitmap(await response.blob())
          const scale = Math.min(1, INLINE_PLANE_SIZE / Math.max(bitmap.width, bitmap.height))
          const canvas = document.createElement("canvas")
          canvas.width = Math.max(1, Math.round(bitmap.width * scale))
          canvas.height = Math.max(1, Math.round(bitmap.height * scale))
          const context = canvas.getContext("2d")
          context.fillStyle = "#ffffff"
          context.fillRect(0, 0, canvas.width, canvas.height)
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
          bitmap.close?.()
          plane = {
            coordinates: corners,
            opacity: planeOpacity ?? floor.planeOpacity ?? DEFAULT_PLANE_OPACITY,
            image: toJpeg(canvas, 0.8),
          }
        } catch (error) {
          planeProblem = `The floor plan could not be read (${error.message}).`
        }
      }
      return {
        group: layout.group,
        floor: { floorId: floor.id, name: floor.name, revision: floor.revision },
        features: floor.features.length,
        preview: previewed.length,
        focus,
        plane,
        ...(planeProblem ? { planeProblem } : {}),
      }
    }

    return Object.freeze({
      show,
      listFeatures,
      inline: inlineSnapshot,
      planeImage,
      preview: previewDraft,
      capture,
      hide,
      /** Drops the preview, keeping the layout (viewer_clear). */
      clearPreview: () => {
        if (!preview) return
        preview = null
        install()
      },
      /** The viewer changed floor: show that floor's layout and plan. */
      syncFloor: () => {
        const matching = floorMatchingViewer()
        if (matching) activeFloorId = matching.id
        if (layout) install()
      },
      /** The map is gone (another map was opened): what was drawn went with it. */
      reset: () => {
        detach()
        layout = null
        preview = null
        activeFloorId = null
      },
      summary: () =>
        layout
          ? {
              group: layout.group,
              floors: layout.floors.length,
              preview: preview ? preview.features.length : 0,
            }
          : null,
    })
  }

  window.MapVXLayout = Object.freeze({ create })
})()
