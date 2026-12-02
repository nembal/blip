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
  /** Largest sideways wobble, in metres. Default 16. On a ring, capped at 15 % of its shortest bounding-box side and at a quarter of its mean width (2·area/perimeter). */
  amplitude?: number
  /** Densify to a point about this many metres apart before the wobble. Default 25; raised so a path gets at most 5000 points. */
  spacing?: number
  /** Rounds of Chaikin corner cutting after the wobble, 0 to 6. Default 2. */
  smoothing?: number
  /** Seeds the wobble. Default: the feature's id, else properties.id, else properties.title. */
  seed?: string | number
  /** 2 or more: the same line retraced by a second hand, a few metres off (for highlightLayers' traceSource). Default 1. */
  pass?: number
}

/**
 * A hand-drawn copy of the input: every LineString, MultiLineString, Polygon and
 * MultiPolygon outer ring is densified, wobbled and smoothed; holes and other geometry pass through.
 * Longitudes are unwrapped (each within 180° of the previous), so a path across the antimeridian stays short.
 * `bbox` members are dropped (they would be stale).
 * Pure and deterministic; the input is never mutated, and ids and properties are kept.
 * Rings stay closed and line endpoints stay put. Coordinates are rounded to 6 decimals.
 */
export declare function sketch<T extends Feature | FeatureCollection | Geometry>(geojson: T, options?: SketchOptions): T
