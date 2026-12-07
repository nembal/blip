// The maplibre-gl namespace and map are typed structurally, so this file needs
// no import from maplibre-gl: pass `maplibregl` and your `Map` as they are.

export declare const ACCURACY_SOURCE: 'blip-player-accuracy'
export declare const ACCURACY_LAYER: 'blip-player-accuracy-fill'

export interface PlayerPosition {
  lng: number
  lat: number
  /** Accuracy radius in metres. */
  accuracy: number
  /** Degrees clockwise from north, or null when unknown. */
  heading: number | null
}

export type PlayerError = 'insecure' | 'unavailable' | 'denied'

export interface PlayerMarkerOptions {
  /** Keep the map centred on the player until the user drags it. Default false. */
  follow?: boolean
  onError?: (reason: PlayerError) => void
  onUpdate?: (position: PlayerPosition) => void
}

export interface PlayerMarker {
  /**
   * Resolves true once location is on, false if it fails or stop() runs first. Call it from a tap.
   * While location is on (or still starting) it returns the same promise; after a failure or
   * stop() it starts afresh, so the same marker can always be retried.
   */
  start(): Promise<boolean>
  /** Removes the marker, accuracy circle and every listener, and resolves a pending start() with false. */
  stop(): void
  /** Turns follow back on and flies to the player. */
  recenter(): void
  getPosition(): PlayerPosition | null
}

/** The parts of the maplibre-gl namespace this module uses. */
export interface MaplibreLike {
  Marker: new (options: { element: HTMLElement; rotationAlignment: 'map' }) => {
    setLngLat(lngLat: [number, number]): any
    setRotation(degrees: number): any
    remove(): any
  }
}

/** The parts of a maplibre-gl Map this module uses. */
export interface MapLike {
  addSource(id: string, source: any): any
  getSource(id: string): any
  removeSource(id: string): any
  addLayer(layer: any, beforeId?: string): any
  getLayer(id: string): any
  removeLayer(id: string): any
  setLayoutProperty(layerId: string, name: string, value: any): any
  getStyle(): { layers: ReadonlyArray<{ id: string; type: string }> }
  on(type: string, listener: (...args: any[]) => void): any
  off(type: string, listener: (...args: any[]) => void): any
  easeTo(options: any): any
  flyTo(options: any): any
  getZoom(): number
}

export declare function createPlayerMarker(maplibregl: MaplibreLike, map: MapLike, options?: PlayerMarkerOptions): PlayerMarker

/** Compass heading of the screen top (degrees clockwise from north), or null. */
export declare function headingFromOrientation(
  event: { webkitCompassHeading?: number; absolute?: boolean; alpha?: number | null },
  screenAngle?: number,
): number | null

/** Signed degrees to turn from `from` to `to`, in (-180, 180]. */
export declare function shortestTurn(from: number, to: number): number

/** A closed GeoJSON polygon approximating a circle of radiusM metres. */
export declare function circlePolygon(lng: number, lat: number, radiusM: number, steps?: number): {
  type: 'Polygon'
  coordinates: [number, number][][]
}
