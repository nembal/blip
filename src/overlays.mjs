// Highlight layers for user GeoJSON: glowing streets and tinted areas that sit
// under every symbol layer (labels and badges) when inserted before
// firstLabelLayerId.
//
// Input features carry properties.kind ('area' | 'street'), properties.color
// (a key of HIGHLIGHT_COLORS, default 'pink') and an optional properties.title.
//
// A feature whose feature-state has `hover` or `selected` set lights up (a
// stronger tint, a wider edge and a soft glow); enableInteraction sets both.
// feature-state needs feature ids: add the source with promoteId (or generateId).
//
//   map.addSource('hl', { type: 'geojson', data, promoteId: 'id' })
//   for (const l of highlightLayers('hl')) map.addLayer(l, firstLabelLayerId(map.getStyle()))
import { highlights, highlightInk, highlightText } from './palettes.mjs'

export const HIGHLIGHT_COLORS = highlights

const colorMatch = () => [
  'match', ['coalesce', ['get', 'color'], 'pink'],
  ...Object.entries(HIGHLIGHT_COLORS).flat(),
  HIGHLIGHT_COLORS.pink,
]
const isArea = ['==', ['get', 'kind'], 'area']
const isStreet = ['==', ['get', 'kind'], 'street']
// Hovered or selected (feature-state, set by enableInteraction).
const ACTIVE = ['any', ['boolean', ['feature-state', 'hover'], false], ['boolean', ['feature-state', 'selected'], false]]
const lit = (on, off) => ['case', ACTIVE, on, off]
// Paint transitions, for when a host changes these values with setPaintProperty.
// (MapLibre does not tween feature-state changes themselves: hover snaps on.)
const EASE = { duration: 150, delay: 0 }
// Street core width: 4px at z12 growing to 12px at z18, a little wider when lit.
const coreWidth = ['interpolate', ['linear'], ['zoom'], 12, lit(5, 4), 18, lit(15, 12)]
const glowWidth = ['interpolate', ['linear'], ['zoom'], 12, 12, 18, 36]
const STYLES = ['clean', 'sketch']

// A title must be a non-empty string: an empty one would place an invisible label.
const hasTitle = ['!=', ['coalesce', ['get', 'title'], ''], '']

// Street titles sit on the bright core, in white with a colour halo. Area titles
// sit on their own tint, where a colour halo vanishes: they are drawn in the
// feature colour with a dark ink halo instead.
const label = (sourceId, layerId, kind, placement, paint) => ({
  id: layerId, type: 'symbol', source: sourceId, filter: ['all', kind, hasTitle],
  layout: {
    'text-field': ['get', 'title'],
    'text-font': ['Nunito Black'],
    'text-size': 15,
    'text-letter-spacing': 0.04,
    'symbol-placement': placement,
    'text-max-width': 8,
    'text-allow-overlap': true, // user titles must not lose a collision to base-map labels
  },
  paint,
})

const round = { 'line-cap': 'round', 'line-join': 'round' }

// style 'clean': a dashed edge (the original look). style 'sketch': a solid
// inked edge traced twice, the second pass thinner, offset and translucent;
// pair it with sketch() from blip-map-style/sketch for the wobbly geometry.
export function highlightLayers(sourceId, { idPrefix = sourceId, style = 'clean', traceSource = sourceId } = {}) {
  if (!STYLES.includes(style)) throw new TypeError(`blip highlightLayers: style must be 'clean' or 'sketch', got ${String(style)}`)
  const id = (n) => `${idPrefix}-${n}`
  const sketchy = style === 'sketch'
  const line = (n, filter, paint, layout = round, source = sourceId) => ({ id: id(n), type: 'line', source, filter, layout, paint })
  return [
    { id: id('area-fill'), type: 'fill', source: sourceId, filter: isArea,
      paint: { 'fill-color': colorMatch(), 'fill-opacity': lit(0.42, 0.22), 'fill-opacity-transition': EASE } },
    // Invisible until the area is hovered or selected.
    line('area-glow', isArea, { 'line-color': colorMatch(), 'line-width': 14, 'line-blur': 8,
      'line-opacity': lit(0.55, 0), 'line-opacity-transition': EASE }),
    sketchy
      ? line('area-edge', isArea, { 'line-color': colorMatch(), 'line-width': lit(5, 3), 'line-width-transition': EASE })
      : { id: id('area-edge'), type: 'line', source: sourceId, filter: isArea,
          paint: { 'line-color': colorMatch(), 'line-width': lit(5, 3), 'line-width-transition': EASE, 'line-dasharray': [2, 1.5] } },
    ...(sketchy ? [line('area-trace', isArea, { 'line-color': colorMatch(), 'line-width': 1.6, 'line-offset': 3, 'line-opacity': 0.75 }, round, traceSource)] : []),
    line('street-glow', isStreet, { 'line-color': colorMatch(), 'line-width': glowWidth, 'line-blur': 6,
      'line-opacity': lit(0.7, 0.35), 'line-opacity-transition': EASE }),
    line('street-core', isStreet, { 'line-color': colorMatch(), 'line-width': coreWidth, 'line-width-transition': EASE }),
    // The second pass on a street is a pale streak inside the core (one in the
    // feature colour would vanish into it), like ink laid down twice.
    ...(sketchy ? [line('street-trace', isStreet, { 'line-color': highlightText, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 18, 3],
      'line-offset': 1.5, 'line-opacity': 0.4 }, round, traceSource)] : []),
    // symbol-placement cannot be data-driven, so titles need two layers: 'label'
    // runs along streets, 'area-label' sits at the centre of areas.
    label(sourceId, id('label'), isStreet, 'line', { 'text-color': highlightText, 'text-halo-color': colorMatch(), 'text-halo-width': 2.5 }),
    label(sourceId, id('area-label'), isArea, 'point', { 'text-color': colorMatch(), 'text-halo-color': highlightInk, 'text-halo-width': 2.5 }),
  ]
}

export function firstLabelLayerId(style) {
  return style.layers.find((l) => l.type === 'symbol')?.id
}

// For map.setStyle(createStyle({...}), { transformStyle: keepOverlays }):
// switching palette, POIs or 3D then goes through MapLibre's style diff (only
// the changed layers are touched, the tiles stay) and your own sources and
// layers come along. "Yours" means every source the next style does not
// define, every layer drawn from one of them, and every layer without a
// source (a background tint) that the next style does not have. Each kept
// layer goes back before the Blip layer that followed it, so highlights stay
// under the labels. A kept layer whose id the next style also uses is
// skipped: the next style wins, and the result stays valid.
export function keepOverlays(previous, next) {
  if (!previous?.sources || !Array.isArray(previous.layers)) return next
  const blipSources = new Set(Object.keys(next.sources ?? {}))
  const nextIds = new Set(next.layers.map((l) => l.id))
  const keptSources = Object.entries(previous.sources).filter(([id]) => !blipSources.has(id))
  const ours = (l) => !nextIds.has(l.id) && (l.source === undefined
    ? true
    : typeof l.source === 'string' && !blipSources.has(l.source) && Object.hasOwn(previous.sources, l.source))
  const sources = keptSources.length ? { ...next.sources, ...Object.fromEntries(keptSources) } : next.sources
  if (!previous.layers.some(ours)) return keptSources.length ? { ...next, sources } : next
  // Each kept layer, keyed by the first later layer of the previous style that the next one still has.
  const before = new Map() // anchor id (or null: the end) -> kept layers, in order
  previous.layers.forEach((layer, i) => {
    if (!ours(layer)) return
    const anchor = previous.layers.slice(i + 1).find((l) => !ours(l) && nextIds.has(l.id))?.id ?? null
    if (!before.has(anchor)) before.set(anchor, [])
    before.get(anchor).push(layer)
  })
  const layers = []
  for (const layer of next.layers) layers.push(...(before.get(layer.id) ?? []), layer)
  layers.push(...(before.get(null) ?? []))
  return { ...next, sources, layers }
}
