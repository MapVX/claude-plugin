/**
 * What of a layout preview is still unsaved. The preview lives in the viewer and the saved draft
 * comes from the portal API, so the viewer only learns that something was saved by reading the
 * floor again and finding it there.
 *
 * A higher floor revision is not enough: someone else may have saved, and then the preview is
 * still pending. Each element is looked for in what was read, and only those found leave it.
 */
import { type LatLng, openRing } from "./layoutGeometry.ts"

/** A feature as the portal API saves it, with the fields this reads. */
export interface SavedFeature {
  readonly id: string
  readonly type: string
  readonly points?: ReadonlyArray<{
    readonly id?: string
    readonly lat: number | string
    readonly lng: number | string
  }>
  readonly tags?: Readonly<Record<string, string>>
}

export interface SavedEdge {
  readonly a: string
  readonly b: string
}

export interface SavedFloor {
  readonly features: readonly SavedFeature[]
  readonly edges: readonly SavedEdge[]
}

/** A proposed feature. `existing` ones change a saved feature, whose id they carry. */
export interface PreviewFeature {
  readonly id: string
  readonly type: string
  readonly points: readonly LatLng[]
  readonly existing?: boolean
}

export interface Preview<F extends PreviewFeature, E extends SavedEdge> {
  readonly floorId: string
  readonly features: readonly F[]
  readonly edges: readonly E[]
}

/** About 2 cm: the preview rounds to 1e-7 degrees, and so may the API. */
const TOLERANCE_DEG = 2e-7

/** The API saves a wall as wallThick and older route points as route_point. */
const sameType = (type: string): string =>
  type === "wall" ? "wallThick" : type === "route_point" ? "routePoint" : type

const toPoints = (points: unknown): LatLng[] =>
  Array.isArray(points)
    ? points.map((point) => ({ lat: Number(point?.lat), lng: Number(point?.lng) }))
    : []

/** The points a saved feature was drawn with: a thick wall comes back as its outline. */
const drawnPoints = (feature: SavedFeature): LatLng[] => {
  const centerline = feature.tags?.["mapvx:centerline"]
  if (feature.type === "wallThick" && centerline) {
    try {
      const line = toPoints(JSON.parse(centerline))
      if (line.length >= 2) return line
    } catch {
      // Not the axis the editor writes: compare the outline.
    }
  }
  const points = toPoints(feature.points)
  return feature.type === "space" ? openRing(points) : points
}

const near = (a: LatLng, b: LatLng): boolean =>
  Math.abs(a.lat - b.lat) <= TOLERANCE_DEG && Math.abs(a.lng - b.lng) <= TOLERANCE_DEG

/** The same corners, whichever one the list starts at and whichever way it goes. */
const sameShape = (a: readonly LatLng[], b: readonly LatLng[]): boolean =>
  a.length === b.length && a.every((point) => b.some((other) => near(point, other)))

/** What a save changes of a feature or an arc: not its arcs' list nor an arc's own id. */
const contentOf = (item: object): string => {
  const { connectedIds: _connected, ...feature } = item as Record<string, unknown>
  return JSON.stringify(feature)
}
const arcContentOf = (edge: object): string => {
  const { id: _id, ...arc } = edge as Record<string, unknown>
  return JSON.stringify(arc)
}

/**
 * The preview without what `after` (the floor just read) has and `before` (the floor as it was
 * read last) did not. Arcs of a saved feature now end on its saved id. Null when nothing is left.
 */
export const dropSaved = <F extends PreviewFeature, E extends SavedEdge>(
  preview: Preview<F, E>,
  before: SavedFloor,
  after: SavedFloor
): Preview<F, E> | null => {
  const known = new Map(before.features.map((feature) => [feature.id, feature]))
  const taken = new Set<string>()
  const savedIds = new Map<string, string>()
  const isSaved = (draft: F): boolean => {
    const match = after.features.find((feature) => {
      if (taken.has(feature.id) || sameType(feature.type) !== sameType(draft.type)) return false
      const previous = known.get(feature.id)
      // A new feature is saved under a new id; a changed one, under its own.
      if (draft.existing ? feature.id !== draft.id : previous) return false
      if (previous && contentOf(previous) === contentOf(feature)) return false
      return sameShape(draft.points, drawnPoints(feature))
    })
    if (!match) return false
    taken.add(match.id)
    savedIds.set(draft.id, match.id)
    return true
  }
  const features = preview.features.filter((draft) => !isSaved(draft))

  // An arc may end on a feature or on its vertex.
  const owner = new Map<string, string>()
  for (const feature of after.features)
    for (const point of feature.points ?? []) if (point.id) owner.set(point.id, feature.id)
  const endsOf = ({ a, b }: SavedEdge): string =>
    [a, b]
      .map((id) => owner.get(id) ?? id)
      .sort()
      .join(" ")
  const arcsOf = (floor: SavedFloor) =>
    new Map(floor.edges.map((edge) => [endsOf(edge), arcContentOf(edge)]))
  const arcsBefore = arcsOf(before)
  const arcsAfter = arcsOf(after)
  const edges = preview.edges
    .map((edge) => ({
      ...edge,
      a: savedIds.get(edge.a) ?? edge.a,
      b: savedIds.get(edge.b) ?? edge.b,
    }))
    .filter((edge) => {
      const saved = arcsAfter.get(endsOf(edge))
      return saved === undefined || saved === arcsBefore.get(endsOf(edge))
    })
  if (features.length === 0 && edges.length === 0) return null
  return { floorId: preview.floorId, features, edges }
}
