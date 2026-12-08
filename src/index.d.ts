// Types for blip-map-style. The style types come from maplibre-gl, the peer
// dependency every MapLibre app already has (a types-only import: nothing of
// maplibre-gl is loaded at runtime).
import type { StyleSpecification, LayerSpecification } from 'maplibre-gl'

/** A flat object of CSS colours. Every built-in palette has exactly these keys. */
export interface Palette {
  land: string
  residential: string
  commercial: string
  industrial: string
  civic: string
  green: string
  pitch: string
  sand: string
  water: string
  waterLine: string
  building: string
  buildingTop: string
  buildingEdge: string
  roadMinor: string
  roadMajor: string
  roadMotorway: string
  path: string
  rail: string
  transit: string
  /** Underground metro lines. Optional in custom palettes: falls back to `transit`. */
  transitTunnel?: string
  runway: string
  boundary: string
  label: string
  labelHalo: string
  waterLabel: string
  waterLabelHalo: string
}

export type PaletteKey = keyof Palette
export type PaletteName = 'day' | 'night'
export type PoiMode = 'none' | 'transit' | 'all'

export declare const palettes: Readonly<Record<PaletteName, Palette>>
export declare const PALETTE_KEYS: readonly PaletteKey[]
export declare const OPTIONAL_PALETTE_KEYS: readonly PaletteKey[]

export interface CreateStyleOptions {
  /** 'day' (default), 'night' or a palette object with every PALETTE_KEYS key (OPTIONAL_PALETTE_KEYS may be left out). */
  palette?: PaletteName | Palette
  /**
   * Where fonts/ and sprites/ live. Default 'https://nembal.github.io/blip/dist/'.
   * A relative URL is resolved against `location.href` in a browser; without a
   * page location (SSR, Node) it throws, so pass an absolute URL there.
   */
  base?: string
  /** TileJSON URL of an OpenMapTiles-schema vector source. Default OpenFreeMap. */
  tiles?: string
  /**
   * Attribution for the tile source. Defaults to the OpenFreeMap / OpenMapTiles /
   * OpenStreetMap credit for the default tiles; for custom `tiles` it is left out
   * so the provider's TileJSON attribution shows.
   */
  attribution?: string
  /** Badge icons from the tiles' poi layer. Default 'transit'. */
  pois?: PoiMode
  /** Extrude buildings by height. Default false. */
  buildings3d?: boolean
}

/**
 * The style createStyle builds: a MapLibre StyleSpecification (version 8), so it
 * passes straight to `new maplibregl.Map({ style })` or `map.setStyle()`.
 */
export type BlipStyle = StyleSpecification & {
  metadata: {
    'blip:palette': PaletteName | 'custom'
    /** The built-in palette's name, or for a custom palette 'night' when the WCAG relative luminance of `land` (hex, rgb() or hsl(); a CSS name counts as day) is under 0.2. The tap cards read it. */
    'blip:theme': 'day' | 'night'
    /** The resolved absolute `base` (fonts/, sprites/ and icons/ live under it). */
    'blip:base': string
  }
  glyphs: string
  sprite: string
}

export type { StyleSpecification, LayerSpecification }

export declare function createStyle(options?: CreateStyleOptions): BlipStyle
