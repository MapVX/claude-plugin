// The inline map: an MCP App page that Claude's desktop app draws under a viewer_inline_map call.
// It gets one floor as the viewer draws it (style, tile features, images, glyphs) with the tool
// result and draws it with MapLibre. It holds no credential and reaches no network: everything it
// shows came with the result.
import { App } from "@modelcontextprotocol/ext-apps"
import { LngLatBounds, Map as MapLibreMap, Marker, NavigationControl, Popup } from "maplibre-gl"
import { buildStyle } from "./floorStyle.js"
import {
  PLAN_URL,
  decodeImages,
  fromBase64,
  setInlineData,
  setupMapLibre,
} from "./maplibreSetup.js"

const SNAPSHOT_KEY = "mapvx/inlineMap"

setupMapLibre()

const elements = {
  title: document.getElementById("title"),
  subtitle: document.getElementById("subtitle"),
  map: document.getElementById("map"),
  message: document.getElementById("message"),
}

const showMessage = (text) => {
  elements.message.textContent = text
  elements.message.hidden = false
}

const cssColor = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

const applyTheme = (context) => {
  const dark =
    context?.theme === "dark" ||
    (!context?.theme && matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.dataset.theme = dark ? "dark" : "light"
}

const pin = (label) => {
  const element = document.createElement("div")
  element.className = "pin"
  element.append(document.createElement("i"))
  if (label) {
    const text = document.createElement("b")
    text.textContent = label
    element.append(text)
  }
  return element
}

let map = null
let lastSnapshot = null
/** What draw() is doing, so a failure says where it happened. */
let step = ""

const draw = async (snapshot) => {
  step = "reading the result"
  lastSnapshot = snapshot
  elements.title.textContent = snapshot.map.title
  const extras = []
  if (snapshot.highlighted.length) extras.push(`${snapshot.highlighted.length} highlighted`)
  if (snapshot.markers.length) extras.push(`${snapshot.markers.length} markers`)
  if (snapshot.route)
    extras.push(
      snapshot.route.otherFloors.length
        ? `route continues on ${snapshot.route.otherFloors.join(", ")}`
        : "route"
    )
  const layout = snapshot.layout ?? null
  if (layout)
    extras.push(
      `layout draft ${layout.floor.name}` +
        (layout.preview ? ` (${layout.preview} previewed, not saved)` : "")
    )
  elements.subtitle.textContent = [snapshot.floor.name, ...extras].join(" · ")

  // The layout's plan goes under the layout's own layers (viewer/layout.js names them mvx-layout-*).
  setInlineData({
    glyphs: snapshot.glyphs,
    plan: layout?.plane ? fromBase64(layout.plane.image) : null,
  })
  step = "decoding the images"
  const images = await decodeImages(snapshot.images ?? [])
  step = "building the style"
  const { style: floorStyle, drawsGeoJson } = buildStyle(snapshot)
  if (layout?.plane) {
    floorStyle.sources["inline-layout-plan"] = {
      type: "image",
      url: PLAN_URL,
      coordinates: layout.plane.coordinates,
    }
    const above = floorStyle.layers.findIndex((layer) => layer.id.startsWith("mvx-layout"))
    floorStyle.layers.splice(above < 0 ? floorStyle.layers.length : above, 0, {
      id: "inline-layout-plan",
      type: "raster",
      source: "inline-layout-plan",
      paint: { "raster-opacity": layout.plane.opacity, "raster-fade-duration": 0 },
    })
  }
  step = "framing the floor"

  const placesById = new Map(snapshot.places.map((place) => [place.id, place]))
  const highlighted = new Set(snapshot.highlighted)
  const routeLines = (snapshot.route?.lines ?? []).filter((line) => line.length > 1)
  // The viewer's route travels in its own GeoJSON sources; without them, draw the route's line.
  if (routeLines.length && !drawsGeoJson) {
    floorStyle.sources["inline-route"] = {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: routeLines.map((line) => ({
          type: "Feature",
          geometry: { type: "LineString", coordinates: line },
          properties: {},
        })),
      },
    }
    floorStyle.layers.push({
      id: "inline-route",
      type: "line",
      source: "inline-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": cssColor("--route"), "line-width": 4 },
    })
  }

  const bounds = new LngLatBounds()
  for (const place of snapshot.places)
    if (place.position) bounds.extend([place.position.lng, place.position.lat])
  // Frame what matters: the route, else the highlighted or selected places, else the whole floor.
  const focus = new LngLatBounds()
  for (const line of routeLines) for (const point of line) focus.extend(point)
  if (focus.isEmpty()) {
    for (const id of [...highlighted, snapshot.selected]) {
      const position = placesById.get(id)?.position
      if (position) focus.extend([position.lng, position.lat])
    }
  }
  for (const marker of snapshot.markers) focus.extend([marker.lng, marker.lat])
  // A previewed layout change is what the map is about; the layout alone, when nothing else is.
  if (layout?.focus && (layout.preview || focus.isEmpty())) {
    focus.extend(layout.focus[0])
    focus.extend(layout.focus[1])
  }

  step = "creating the map"
  elements.map.hidden = false
  elements.message.hidden = true
  map?.remove()
  map = new MapLibreMap({
    container: elements.map,
    style: floorStyle,
    bounds: focus.isEmpty() ? (bounds.isEmpty() ? undefined : bounds) : focus,
    fitBoundsOptions: { padding: 48, maxZoom: 19.5 },
    center: bounds.isEmpty() ? [snapshot.camera.lng, snapshot.camera.lat] : undefined,
    zoom: bounds.isEmpty() ? snapshot.camera.zoom : undefined,
    bearing: snapshot.camera.bearing ?? 0,
    maxPitch: 0,
    attributionControl: false,
    dragRotate: false,
  })
  map.addControl(new NavigationControl({ showCompass: false }), "top-right")
  step = "adding pins"
  const addImage = (id) => {
    const image = images.get(id)
    if (image && !map.hasImage(id)) map.addImage(id, image.bitmap, image.options)
  }
  map.on("styleimagemissing", (event) => addImage(event.id))

  // Pins where the map draws nothing of its own: the selected place, highlighted places with no
  // shape, and Claude's markers. Shaped places are colored by the viewer's own style.
  for (const place of snapshot.places) {
    if (!place.position) continue
    if (place.id === snapshot.selected || (highlighted.has(place.id) && !place.shaped)) {
      new Marker({ element: pin(place.title) })
        .setLngLat([place.position.lng, place.position.lat])
        .addTo(map)
    }
  }
  for (const marker of snapshot.markers)
    new Marker({ element: pin(marker.label) }).setLngLat([marker.lng, marker.lat]).addTo(map)

  // A place is anything drawn with its id (`ref`): its area, its logo, its icon.
  const placeAt = (point) => {
    for (const feature of map.queryRenderedFeatures(point)) {
      const place = placesById.get(feature.properties?.ref)
      if (place) return place
    }
    return null
  }
  const popup = new Popup({ closeButton: false, offset: 6 })
  map.on("click", (event) => {
    const place = placeAt(event.point)
    if (!place) {
      popup.remove()
      return
    }
    const body = document.createElement("div")
    const title = document.createElement("strong")
    title.className = "popup-title"
    title.textContent = place.title
    body.append(title)
    if (place.category) {
      const category = document.createElement("div")
      category.className = "popup-category"
      category.textContent = place.category
      body.append(category)
    }
    popup.setLngLat(event.lngLat).setDOMContent(body).addTo(map)
  })
  map.on("mousemove", (event) => {
    map.getCanvas().style.cursor = placeAt(event.point) ? "pointer" : ""
  })
  step = ""
}

const show = async (snapshot) => {
  try {
    await draw(snapshot)
  } catch (error) {
    // Enough to tell what failed without a console: the step, what came, and where it broke.
    const came = Object.entries(snapshot)
      .map(
        ([key, value]) =>
          `${key}:${Array.isArray(value) ? value.length : value === null ? "null" : typeof value}`
      )
      .join(" ")
    const at = String(error?.stack ?? "")
      .split("\n")
      .slice(1, 4)
      .map((line) => line.trim())
      .join(" | ")
    showMessage(
      `The map could not be drawn while ${step || "drawing"}: ${error?.message ?? error}. Received ${came}. ${at}`
    )
  }
}

const app = new App({ name: "mapvx-inline-map", version: "0.2.0" }, {}, { autoResize: true })

app.ontoolresult = (result) => {
  if (result.isError) {
    showMessage(
      result.content?.find((item) => item.type === "text")?.text ?? "The map could not be read."
    )
    return
  }
  const snapshot = result._meta?.[SNAPSHOT_KEY]
  if (!snapshot?.style) {
    showMessage("This result carries no map to draw.")
    return
  }
  show(snapshot)
}
app.onhostcontextchanged = (context) => {
  const before = document.documentElement.dataset.theme
  applyTheme(context)
  // The map keeps the viewer's colors; the fallback route line takes the theme's: draw again.
  if (lastSnapshot && before !== document.documentElement.dataset.theme) show(lastSnapshot)
}

applyTheme()
try {
  await app.connect()
  applyTheme(app.getHostContext())
} catch (error) {
  showMessage(`Not connected to Claude: ${error?.message ?? error}`)
}
