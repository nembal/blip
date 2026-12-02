// GeoJSON is typed structurally here, so this file needs no @types/geojson.
export type Position = number[]
export type Geometry =
  | { type: 'Point'; coordinates: Position }
  | { type: 'MultiPoint'; coordinates: Position[] }
  | { type: 'LineString'; coordinates: Position[] }
  | { type: 'MultiLineString'; coordinates: Position[][] }
  | { type: 'Polygon'; coordinates: Position[][] }
  | { type: 'MultiPolygon'; coordinates: Position[][][] }
  | { type: 'GeometryCollection'; geometries: Geometry[] }
export interface Feature<P = Record<string, unknown> | null> {
  type: 'Feature'
  id?: string | number
  properties: P
  geometry: Geometry | null
}
export interface FeatureCollection<P = Record<string, unknown> | null> {
  type: 'FeatureCollection'
  features: Feature<P>[]
}

export interface SketchOptions {
  /** Largest sideways wobble, in metres. Default 10. Clamped to 15 % of a ring's shortest bounding-box side. */
  amplitude?: number
  /** Densify to a point about this many metres apart before the wobble. Default 25. */
  spacing?: number
  /** Rounds of Chaikin corner cutting after the wobble, 0 to 6. Default 2. */
  smoothing?: number
  /** Seeds the wobble. Default: the feature's id, else properties.id, else properties.title. */
  seed?: string | number
}

/**
 * A hand-drawn copy of the input: every LineString, MultiLineString, Polygon and
 * MultiPolygon is densified, wobbled and smoothed; other geometry passes through.
 * Pure and deterministic; the input is never mutated, and ids and properties are kept.
 * Rings stay closed and line endpoints stay put. Coordinates are rounded to 6 decimals.
 */
export declare function sketch<T extends Feature | FeatureCollection | Geometry>(geojson: T, options?: SketchOptions): T
