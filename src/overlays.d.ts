import type { LayerSpecification } from './index.js'

export type HighlightColor = 'pink' | 'gold' | 'mint' | 'sky' | 'violet'

/** Highlight colour name -> CSS colour. */
export declare const HIGHLIGHT_COLORS: Readonly<Record<HighlightColor, string>>

/** Properties the highlight layers read from each GeoJSON feature. */
export interface HighlightProperties {
  kind: 'area' | 'street'
  /** Default 'pink'. */
  color?: HighlightColor
  title?: string
}

export interface HighlightLayersOptions {
  /** Layer id prefix. Defaults to the source id. */
  idPrefix?: string
}

/**
 * Six layers: `<idPrefix>-area-fill`, `-area-edge`, `-street-glow`,
 * `-street-core`, `-label` and `-area-label`.
 */
export declare function highlightLayers(sourceId: string, options?: HighlightLayersOptions): LayerSpecification[]

/** Id of the first symbol layer (insert overlays before it), or undefined. */
export declare function firstLabelLayerId(style: { layers: ReadonlyArray<{ id: string; type: string }> }): string | undefined
