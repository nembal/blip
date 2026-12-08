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
  /** Shown as a paragraph in the card enableInteraction opens for the feature. */
  note?: string
  /** A Blip icon name (e.g. 'stupa') shown as the card's badge image. */
  icon?: string
  /** Feature id for feature-state (hover, selected): add the source with promoteId: 'id'. */
  id?: string | number
}

/** 'clean': a dashed area edge. 'sketch': a solid inked edge traced twice, and a traced street core; pair it with sketch(). */
export type HighlightStyle = 'clean' | 'sketch'

export interface HighlightLayersOptions {
  /** Layer id prefix. Defaults to the source id. */
  idPrefix?: string
  /** Default 'clean'. An unknown value throws. */
  style?: HighlightStyle
  /** Source of the 'sketch' trace layers (`-area-trace`, `-street-trace`). Default: sourceId. Feed it `sketch(data, { pass: 2 })` for a second pass with its own wobble. */
  traceSource?: string
}

/**
 * Seven layers: `<idPrefix>-area-fill`, `-area-glow`, `-area-edge`,
 * `-street-glow`, `-street-core`, `-label` and `-area-label`. Style 'sketch'
 * adds `-area-trace` after `-area-edge` and `-street-trace` after
 * `-street-core` (nine layers).
 *
 * A feature whose feature-state has `hover` or `selected` true lights up:
 * stronger tint, wider edge, a glow (`-area-glow`), a brighter street glow and
 * a wider core. feature-state needs ids: add the source with `promoteId: 'id'`
 * or `generateId: true`.
 */
export declare function highlightLayers(sourceId: string, options?: HighlightLayersOptions): LayerSpecification[]

/**
 * A MapLibre `transformStyle` function: `map.setStyle(createStyle({ ... }), { transformStyle: keepOverlays })`
 * switches palette, POIs or 3D through the style diff (no reload, the tiles stay) and carries your own
 * sources, every layer drawn from them and every source-less layer (a background tint) into the next style, each before
 * the Blip layer that followed it. A source counts as yours when the next style does not define it; a kept layer whose id
 * the next style also uses is skipped (the next style wins). Returns `next` unchanged when there is nothing to keep.
 */
export declare function keepOverlays<T extends { sources: Record<string, unknown>; layers: ReadonlyArray<{ id: string; source?: unknown }> }>(
  previous: { sources?: Record<string, unknown>; layers?: ReadonlyArray<{ id: string; source?: unknown }> } | undefined,
  next: T,
): T

/** Id of the first symbol layer (insert overlays before it), or undefined. */
export declare function firstLabelLayerId(style: { layers: ReadonlyArray<{ id: string; type: string }> }): string | undefined
