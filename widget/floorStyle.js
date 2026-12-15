// Turns what the viewer page sends (its style's layers and the features of the tiles it had
// loaded) into a MapLibre style the inline map can draw with no network: every vector source
// becomes GeoJSON. Pure functions, so they can be tested without a map.
//
// MapLibre hands vector features back tile by tile, and each piece also covers its tile's buffer.
// Drawn as is, neighbouring pieces overlap, and every outline shows the tile cuts as stray lines
// across places. So each piece is cut to its own tile, and the outlines are drawn from the cut
// rings minus the edges that lie on a tile border.

/** Where the inline map serves the glyphs the viewer sent (see main.js). */
export const GLYPHS_URL = "mapvx-inline://glyphs/{fontstack}/{range}.pbf"

const EPSILON = 1e-9

/**
 * Bounds of a web-mercator tile, in degrees.
 * @returns {{ west: number, south: number, east: number, north: number }}
 */
export const tileBounds = (z, x, y) => {
  const n = 2 ** z
  const latitude = (row) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * row) / n))) * 180) / Math.PI
  return {
    west: (x / n) * 360 - 180,
    east: ((x + 1) / n) * 360 - 180,
    north: latitude(y),
    south: latitude(y + 1),
  }
}

// The four sides of a box, for Sutherland–Hodgman: whether a point is inside, and where a segment
// crosses the side.
const SIDES = [
  { inside: ([x], b) => x >= b.west, cross: (p, q, b) => atX(p, q, b.west) },
  { inside: ([x], b) => x <= b.east, cross: (p, q, b) => atX(p, q, b.east) },
  { inside: ([, y], b) => y >= b.south, cross: (p, q, b) => atY(p, q, b.south) },
  { inside: ([, y], b) => y <= b.north, cross: (p, q, b) => atY(p, q, b.north) },
]
const atX = ([x1, y1], [x2, y2], x) => [x, y1 + ((y2 - y1) * (x - x1)) / (x2 - x1)]
const atY = ([x1, y1], [x2, y2], y) => [x1 + ((x2 - x1) * (y - y1)) / (y2 - y1), y]

/**
 * Cuts a closed ring to a box. Returns the cut ring, closed, or null when nothing of it is left.
 */
export const clipRing = (ring, bounds) => {
  let points = ring.slice(0, -1)
  for (const side of SIDES) {
    if (points.length === 0) break
    const input = points
    points = []
    for (let i = 0; i < input.length; i += 1) {
      const current = input[i]
      const previous = input[(i + input.length - 1) % input.length]
      const currentIn = side.inside(current, bounds)
      const previousIn = side.inside(previous, bounds)
      if (currentIn) {
        if (!previousIn) points.push(side.cross(previous, current, bounds))
        points.push(current)
      } else if (previousIn) {
        points.push(side.cross(previous, current, bounds))
      }
    }
  }
  if (points.length < 3) return null
  return [...points, points[0]]
}

/** Cuts a line to a box (Liang–Barsky per segment). Returns the pieces left inside. */
export const clipLine = (line, bounds) => {
  const pieces = []
  let piece = null
  for (let i = 0; i + 1 < line.length; i += 1) {
    const [x1, y1] = line[i]
    const [x2, y2] = line[i + 1]
    const dx = x2 - x1
    const dy = y2 - y1
    let t0 = 0
    let t1 = 1
    const edges = [
      [-dx, x1 - bounds.west],
      [dx, bounds.east - x1],
      [-dy, y1 - bounds.south],
      [dy, bounds.north - y1],
    ]
    let outside = false
    for (const [p, q] of edges) {
      if (p === 0) {
        if (q < 0) outside = true
      } else {
        const t = q / p
        if (p < 0) t0 = Math.max(t0, t)
        else t1 = Math.min(t1, t)
      }
    }
    if (outside || t0 > t1) {
      piece = null
      continue
    }
    const start = t0 === 0 ? line[i] : [x1 + t0 * dx, y1 + t0 * dy]
    const end = t1 === 1 ? line[i + 1] : [x1 + t1 * dx, y1 + t1 * dy]
    if (!piece || t0 !== 0) {
      piece = [start]
      pieces.push(piece)
    }
    piece.push(end)
    if (t1 !== 1) piece = null
  }
  return pieces.filter((part) => part.length > 1)
}

const onBorder = ([x1, y1], [x2, y2], b) =>
  (Math.abs(x1 - b.west) < EPSILON && Math.abs(x2 - b.west) < EPSILON) ||
  (Math.abs(x1 - b.east) < EPSILON && Math.abs(x2 - b.east) < EPSILON) ||
  (Math.abs(y1 - b.south) < EPSILON && Math.abs(y2 - b.south) < EPSILON) ||
  (Math.abs(y1 - b.north) < EPSILON && Math.abs(y2 - b.north) < EPSILON)

/** The edges of a cut ring as lines, leaving out those on the tile's border. */
export const ringOutline = (ring, bounds) => {
  const lines = []
  let line = null
  for (let i = 0; i + 1 < ring.length; i += 1) {
    if (bounds && onBorder(ring[i], ring[i + 1], bounds)) {
      line = null
      continue
    }
    if (!line) {
      line = [ring[i]]
      lines.push(line)
    }
    line.push(ring[i + 1])
  }
  // A ring whose cut starts mid-outline: join its last piece to its first.
  if (lines.length > 1 && line && lines[0][0] === line[line.length - 1]) {
    lines[0] = [...line.slice(0, -1), ...lines[0]]
    lines.pop()
  }
  return lines
}

const multi = (type, parts) =>
  parts.length === 1
    ? { type, coordinates: parts[0] }
    : { type: `Multi${type}`, coordinates: parts }

/**
 * Cuts one feature to the tile it came from.
 * @returns {{ fill: object | null, outline: object | null }} The geometry to fill or place, and the
 *   lines to draw for line layers (a polygon's outline without its tile cuts).
 */
export const cutToTile = (geometry, tile) => {
  const bounds = tile ? tileBounds(...tile) : null
  const { type, coordinates } = geometry
  if (type === "Point" || type === "MultiPoint") {
    const points = (type === "Point" ? [coordinates] : coordinates).filter(
      ([x, y]) =>
        !bounds || (x >= bounds.west && x < bounds.east && y > bounds.south && y <= bounds.north)
    )
    const fill = points.length ? multi("Point", points) : null
    return { fill, outline: fill }
  }
  if (type === "LineString" || type === "MultiLineString") {
    const lines = type === "LineString" ? [coordinates] : coordinates
    const pieces = bounds ? lines.flatMap((line) => clipLine(line, bounds)) : lines
    const fill = pieces.length ? multi("LineString", pieces) : null
    return { fill, outline: fill }
  }
  if (type === "Polygon" || type === "MultiPolygon") {
    const polygons = type === "Polygon" ? [coordinates] : coordinates
    const cut = []
    for (const polygon of polygons) {
      const [outer, ...holes] = polygon.map((ring) => (bounds ? clipRing(ring, bounds) : ring))
      if (outer) cut.push([outer, ...holes.filter(Boolean)])
    }
    if (!cut.length) return { fill: null, outline: null }
    const lines = cut.flat().flatMap((ring) => ringOutline(ring, bounds))
    return {
      fill: multi("Polygon", cut),
      outline: lines.length ? multi("LineString", lines) : null,
    }
  }
  return { fill: null, outline: null }
}

const collection = (features) => ({ type: "FeatureCollection", features })

/**
 * The style the inline map draws.
 * @param snapshot What viewer_inline_map returned in `_meta` (see viewer/app.js `readStyle`).
 * @returns {{ style: object, drawsGeoJson: boolean }} The style, and whether the viewer's own GeoJSON
 *   sources (routes, drawn shapes) came with it.
 */
export const buildStyle = (snapshot) => {
  const sources = {}
  const tileSources = new Map()
  snapshot.tiles.forEach(({ source, sourceLayer, fragments }, index) => {
    const fill = []
    const outline = []
    let hasPolygons = false
    for (const { g, t, p } of fragments) {
      const cut = cutToTile(g, t)
      if (cut.fill) fill.push({ type: "Feature", geometry: cut.fill, properties: p })
      if (cut.outline) outline.push({ type: "Feature", geometry: cut.outline, properties: p })
      if (g.type.endsWith("Polygon")) hasPolygons = true
    }
    const id = `tiles-${index}`
    sources[id] = { type: "geojson", data: collection(fill), tolerance: 0.1, maxzoom: 22 }
    if (hasPolygons)
      sources[`${id}-outline`] = {
        type: "geojson",
        data: collection(outline),
        tolerance: 0.1,
        maxzoom: 22,
      }
    tileSources.set(`${source}/${sourceLayer}`, { id, hasPolygons })
  })

  let drawsGeoJson = false
  for (const [id, source] of Object.entries(snapshot.style.sources)) {
    if (source.type !== "geojson") continue
    sources[id] = source
    drawsGeoJson = true
  }

  const layers = []
  for (const original of snapshot.style.layers) {
    const layer = structuredClone(original)
    if (layer.type !== "background") {
      const kind = snapshot.style.sources[layer.source]?.type
      if (kind === "vector") {
        const tiles = tileSources.get(`${layer.source}/${layer["source-layer"]}`)
        if (!tiles) continue
        layer.source = layer.type === "line" && tiles.hasPolygons ? `${tiles.id}-outline` : tiles.id
        delete layer["source-layer"]
      } else if (kind !== "geojson") {
        continue
      }
    }
    // A fill's own outline would trace the tile cuts: line layers draw the outlines instead.
    if (layer.type === "fill" && layer.paint) delete layer.paint["fill-outline-color"]
    layers.push(layer)
  }

  return { style: { version: 8, glyphs: GLYPHS_URL, sources, layers }, drawsGeoJson }
}
