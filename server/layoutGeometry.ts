/**
 * Geometry of the layout editor's floor plans and drafts, shared by the viewer page (bundled as
 * `plugin/viewer/vendor/layout-geometry.js`, global `MapVXLayoutGeometry`) and the tests.
 *
 * The plane maths copies the client portal's, so a plan lands where the editor puts it:
 * `computeFloorPlaneCorners` and `resolveFloorPlaneHeight` in
 * mvx-client-portal `src/app/modules/admin/utils/map-editor-floor-position.util.ts`, and
 * `offsetLatLngByMeters` in `src/app/modules/shared/utils/geo-meters.util.ts`.
 */

export interface LatLng {
  readonly lat: number
  readonly lng: number
}

/** A floor plan's placement over the map (`MapsGroupFloor.plane`, MBE-612). */
export interface PlaneTransform {
  readonly center: LatLng
  /** Real-world width of the image, in meters. */
  readonly widthMeters: number
  /** Real-world height; derived from the image's aspect when absent. */
  readonly heightMeters?: number
  /** Clockwise, degrees. */
  readonly rotationDeg: number
}

/** A placed floor plan: its transform and the pixel size of its image. */
export interface Plane {
  readonly transform: PlaneTransform
  readonly imageWidth: number
  readonly imageHeight: number
}

/** `[lng, lat]`, the order MapLibre's image source takes. */
export type LngLatPair = readonly [number, number]

/** Meters per degree of latitude (WGS84 mean), as the portal uses it. */
export const METERS_PER_DEGREE_LAT = 111320

const metersPerDegreeLng = (lat: number): number => {
  const clamped = Math.min(89.9, Math.max(-89.9, lat))
  return METERS_PER_DEGREE_LAT * Math.cos((clamped * Math.PI) / 180)
}

/** Offsets a point by east/north meters. */
export const offsetLatLngByMeters = (origin: LatLng, east: number, north: number): LatLng => ({
  lat: origin.lat + north / METERS_PER_DEGREE_LAT,
  lng: origin.lng + east / metersPerDegreeLng(origin.lat),
})

/** East/north meters of `point` from `origin`, the inverse of {@link offsetLatLngByMeters}. */
export const metersFrom = (origin: LatLng, point: LatLng): { east: number; north: number } => ({
  east: (point.lng - origin.lng) * metersPerDegreeLng(origin.lat),
  north: (point.lat - origin.lat) * METERS_PER_DEGREE_LAT,
})

const finite = (value: unknown): number | null => {
  // `Number(null)` and `Number("")` are 0: an absent value must not become the equator.
  if (value === null || value === undefined || (typeof value === "string" && !value.trim()))
    return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/**
 * The transform of a floor as the portal API sends it, or null when the floor has no plan placed.
 * The API sends some numbers as decimal strings: they are coerced here, as the portal does.
 */
export const readPlaneTransform = (plane: unknown): PlaneTransform | null => {
  if (!plane || typeof plane !== "object") return null
  const raw = plane as Record<string, unknown>
  const center = raw.center as Record<string, unknown> | undefined
  const lat = finite(center?.lat)
  const lng = finite(center?.lng)
  const widthMeters = finite(raw.widthMeters)
  if (lat === null || lng === null || widthMeters === null || widthMeters <= 0) return null
  const heightMeters = finite(raw.heightMeters)
  const rotation = finite(raw.rotationDeg) ?? 0
  return {
    center: { lat, lng },
    widthMeters,
    ...(heightMeters !== null && heightMeters > 0 ? { heightMeters } : {}),
    rotationDeg: ((rotation % 360) + 360) % 360,
  }
}

/** The plan's real-world height: the stored one, or the width times the image's aspect. */
export const planeHeightMeters = (transform: PlaneTransform, aspectRatio: number): number => {
  const aspect = Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 1
  return transform.heightMeters !== undefined && transform.heightMeters > 0
    ? transform.heightMeters
    : transform.widthMeters * aspect
}

/** East/north meters of a point given in the plan's local frame (x east, y north), rotated. */
const rotate = (x: number, y: number, rotationDeg: number) => {
  const theta = (rotationDeg * Math.PI) / 180
  const cos = Math.cos(theta)
  const sin = Math.sin(theta)
  // Clockwise rotation on an east/north plane, as the portal does it.
  return { east: x * cos + y * sin, north: -x * sin + y * cos }
}

/**
 * The image's four corners (top-left, top-right, bottom-right, bottom-left) as `[lng, lat]`:
 * the `coordinates` of a MapLibre image source.
 */
export const planeCorners = (
  transform: PlaneTransform,
  aspectRatio: number
): [LngLatPair, LngLatPair, LngLatPair, LngLatPair] => {
  const halfWidth = transform.widthMeters / 2
  const halfHeight = planeHeightMeters(transform, aspectRatio) / 2
  const local: Array<[number, number]> = [
    [-halfWidth, halfHeight],
    [halfWidth, halfHeight],
    [halfWidth, -halfHeight],
    [-halfWidth, -halfHeight],
  ]
  return local.map(([x, y]) => {
    const { east, north } = rotate(x, y, transform.rotationDeg)
    const point = offsetLatLngByMeters(transform.center, east, north)
    return [point.lng, point.lat] as LngLatPair
  }) as [LngLatPair, LngLatPair, LngLatPair, LngLatPair]
}

const aspectOf = (plane: Plane) =>
  plane.imageWidth > 0 && plane.imageHeight > 0 ? plane.imageHeight / plane.imageWidth : 1

/**
 * The map position of a pixel of the plan's image (x to the right, y down, from the top-left
 * corner of the full-size image).
 */
export const pixelToLatLng = (plane: Plane, x: number, y: number): LatLng => {
  const { transform } = plane
  const height = planeHeightMeters(transform, aspectOf(plane))
  const localX = (x / plane.imageWidth - 0.5) * transform.widthMeters
  const localY = (0.5 - y / plane.imageHeight) * height
  const { east, north } = rotate(localX, localY, transform.rotationDeg)
  return offsetLatLngByMeters(transform.center, east, north)
}

/** The pixel of the plan's full-size image at a map position: the inverse of {@link pixelToLatLng}. */
export const latLngToPixel = (plane: Plane, point: LatLng): { x: number; y: number } => {
  const { transform } = plane
  const height = planeHeightMeters(transform, aspectOf(plane))
  const { east, north } = metersFrom(transform.center, point)
  // The inverse of a clockwise rotation is the same rotation by the opposite angle.
  const { east: localX, north: localY } = rotate(east, north, -transform.rotationDeg)
  return {
    x: (localX / transform.widthMeters + 0.5) * plane.imageWidth,
    y: (0.5 - localY / height) * plane.imageHeight,
  }
}

/**
 * How a crop of the plan was shown: the crop's top-left pixel in the full-size image and how much
 * it was scaled. A pixel read on that picture maps back with {@link framePixelToImage}.
 */
export interface ImageFrame {
  readonly x: number
  readonly y: number
  readonly scale: number
}

export const framePixelToImage = (frame: ImageFrame, x: number, y: number) => ({
  x: frame.x + x / frame.scale,
  y: frame.y + y / frame.scale,
})

// ── Draft checks ─────────────────────────────────────────────────────────────

/** Feature types of the editor's wire format (`MapFeatureValidations.ts` in backend-mono). */
export const FEATURE_TYPES = [
  "space",
  "wall",
  "wallThick",
  "stairs",
  "node",
  "routePoint",
  "door",
  "poi",
] as const
export type FeatureType = (typeof FEATURE_TYPES)[number]

/** How many points each type needs (backend-mono `MIN_POINTS`): one-point types need exactly one. */
export const MIN_POINTS: Readonly<Record<FeatureType, number>> = {
  space: 3,
  wall: 2,
  wallThick: 2,
  stairs: 2,
  node: 1,
  routePoint: 1,
  door: 1,
  poi: 1,
}

export const isSinglePoint = (type: FeatureType): boolean =>
  type === "node" || type === "routePoint" || type === "door" || type === "poi"

/** A ring without its closing point: the editor stores rings open. */
export const openRing = (points: readonly LatLng[]): LatLng[] => {
  const ring = [...points]
  while (
    ring.length > 1 &&
    ring[0].lat === ring[ring.length - 1].lat &&
    ring[0].lng === ring[ring.length - 1].lng
  ) {
    ring.pop()
  }
  return ring
}

/** Area of a ring in square meters (shoelace on a local flat plane). */
export const ringAreaSquareMeters = (points: readonly LatLng[]): number => {
  if (points.length < 3) return 0
  const origin = points[0]
  const local = points.map((point) => metersFrom(origin, point))
  let twice = 0
  for (let index = 0; index < local.length; index += 1) {
    const a = local[index]
    const b = local[(index + 1) % local.length]
    twice += a.east * b.north - b.east * a.north
  }
  return Math.abs(twice) / 2
}

type Xy = { east: number; north: number }

const cross = (o: Xy, a: Xy, b: Xy) =>
  (a.east - o.east) * (b.north - o.north) - (a.north - o.north) * (b.east - o.east)

/** Whether two segments cross at a single point inside both (touching or collinear does not count). */
const segmentsCross = (a1: Xy, a2: Xy, b1: Xy, b2: Xy, epsilon: number) => {
  const d1 = cross(b1, b2, a1)
  const d2 = cross(b1, b2, a2)
  const d3 = cross(a1, a2, b1)
  const d4 = cross(a1, a2, b2)
  return (
    ((d1 > epsilon && d2 < -epsilon) || (d1 < -epsilon && d2 > epsilon)) &&
    ((d3 > epsilon && d4 < -epsilon) || (d3 < -epsilon && d4 > epsilon))
  )
}

/** Distance from a point to a segment, in meters. */
const distanceToSegment = (p: Xy, a: Xy, b: Xy) => {
  const dx = b.east - a.east
  const dy = b.north - a.north
  const length = dx * dx + dy * dy
  const t =
    length === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.east - a.east) * dx + (p.north - a.north) * dy) / length))
  return Math.hypot(p.east - (a.east + t * dx), p.north - (a.north + t * dy))
}

/** Strictly inside a ring: further than `margin` meters from its edges. */
const strictlyInside = (p: Xy, ring: readonly Xy[], margin: number) => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i]
    const b = ring[j]
    if (distanceToSegment(p, a, b) <= margin) return false
    if (
      a.north > p.north !== b.north > p.north &&
      p.east < ((b.east - a.east) * (p.north - a.north)) / (b.north - a.north) + a.east
    ) {
      inside = !inside
    }
  }
  return inside
}

/**
 * Whether two rings overlap by more than a shared edge: an edge crosses the other ring, or a
 * vertex (or the centroid) lies inside the other by more than `marginMeters`. Neighbouring stores
 * that share a wall do not overlap.
 */
export const ringsOverlap = (
  first: readonly LatLng[],
  second: readonly LatLng[],
  marginMeters = 0.05
): boolean => {
  if (first.length < 3 || second.length < 3) return false
  const origin = first[0]
  const a = first.map((point) => metersFrom(origin, point))
  const b = second.map((point) => metersFrom(origin, point))
  const epsilon = 1e-9
  for (let i = 0; i < a.length; i += 1) {
    for (let j = 0; j < b.length; j += 1) {
      if (segmentsCross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length], epsilon)) {
        return true
      }
    }
  }
  const centroid = (ring: readonly Xy[]): Xy => ({
    east: ring.reduce((sum, p) => sum + p.east, 0) / ring.length,
    north: ring.reduce((sum, p) => sum + p.north, 0) / ring.length,
  })
  return (
    a.some((p) => strictlyInside(p, b, marginMeters)) ||
    b.some((p) => strictlyInside(p, a, marginMeters)) ||
    strictlyInside(centroid(a), b, marginMeters) ||
    strictlyInside(centroid(b), a, marginMeters)
  )
}

/** Whether a point lies inside a ring (on the edge counts as inside). */
export const pointInRing = (point: LatLng, ring: readonly LatLng[]): boolean => {
  if (ring.length < 3) return false
  const origin = ring[0]
  const p = metersFrom(origin, point)
  const local = ring.map((vertex) => metersFrom(origin, vertex))
  for (let i = 0, j = local.length - 1; i < local.length; j = i, i += 1) {
    if (distanceToSegment(p, local[i], local[j]) <= 0.05) return true
  }
  return strictlyInside(p, local, 0)
}
