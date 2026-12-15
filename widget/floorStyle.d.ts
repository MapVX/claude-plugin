// Types of floorStyle.js, for the tests (the widget itself is plain JavaScript).
import type { Geometry, Position } from "geojson"

export interface Bounds {
  readonly west: number
  readonly south: number
  readonly east: number
  readonly north: number
}

/** One tile's piece of a feature, as the viewer sends it: geometry, tile `[z, x, y]`, properties. */
export interface Fragment {
  readonly g: { readonly type: string; readonly coordinates: unknown }
  readonly t: readonly [number, number, number] | null
  readonly p: Readonly<Record<string, unknown>>
}

export interface FloorSnapshot {
  readonly style: {
    readonly sources: Readonly<
      Record<string, { readonly type: string; readonly [key: string]: unknown }>
    >
    readonly layers: ReadonlyArray<Record<string, unknown>>
  }
  readonly tiles: ReadonlyArray<{
    readonly source: string
    readonly sourceLayer: string
    readonly fragments: readonly Fragment[]
  }>
}

export declare const GLYPHS_URL: string
export declare function tileBounds(z: number, x: number, y: number): Bounds
export declare function clipRing(ring: Position[], bounds: Bounds): Position[] | null
export declare function clipLine(line: Position[], bounds: Bounds): Position[][]
export declare function ringOutline(ring: Position[], bounds: Bounds | null): Position[][]
export declare function cutToTile(
  geometry: Fragment["g"],
  tile: Fragment["t"]
): { fill: Geometry | null; outline: Geometry | null }
/** A MapLibre style spec, read freely by the tests; maplibre-gl's own types are not worth importing here. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type StyleSpec = Record<string, any>

export declare function buildStyle(snapshot: FloorSnapshot): {
  style: StyleSpec
  drawsGeoJson: boolean
}
