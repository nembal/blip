// Highlight layers for user GeoJSON: glowing streets and tinted areas that sit
// under every symbol layer (labels and badges) when inserted before
// firstLabelLayerId.
//
// Input features carry properties.kind ('area' | 'street'), properties.color
// (a key of HIGHLIGHT_COLORS, default 'pink') and an optional properties.title.
//
//   map.addSource('hl', { type: 'geojson', data })
//   for (const l of highlightLayers('hl')) map.addLayer(l, firstLabelLayerId(map.getStyle()))
import { highlights, highlightText } from './palettes.mjs'

export const HIGHLIGHT_COLORS = highlights

const colorMatch = () => [
  'match', ['coalesce', ['get', 'color'], 'pink'],
  ...Object.entries(HIGHLIGHT_COLORS).flat(),
  HIGHLIGHT_COLORS.pink,
]
const isArea = ['==', ['get', 'kind'], 'area']
const isStreet = ['==', ['get', 'kind'], 'street']
// Street core width: 4px at z12 growing to 12px at z18.
const coreWidth = ['interpolate', ['linear'], ['zoom'], 12, 4, 18, 12]
const glowWidth = ['interpolate', ['linear'], ['zoom'], 12, 12, 18, 36]

// A title must be a non-empty string: an empty one would place an invisible label.
const hasTitle = ['!=', ['coalesce', ['get', 'title'], ''], '']

const label = (sourceId, layerId, kind, placement) => ({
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
  paint: { 'text-color': highlightText, 'text-halo-color': colorMatch(), 'text-halo-width': 2.5 },
})

export function highlightLayers(sourceId, { idPrefix = sourceId } = {}) {
  const id = (n) => `${idPrefix}-${n}`
  return [
    { id: id('area-fill'), type: 'fill', source: sourceId, filter: isArea,
      paint: { 'fill-color': colorMatch(), 'fill-opacity': 0.22 } },
    { id: id('area-edge'), type: 'line', source: sourceId, filter: isArea,
      paint: { 'line-color': colorMatch(), 'line-width': 3, 'line-dasharray': [2, 1.5] } },
    { id: id('street-glow'), type: 'line', source: sourceId, filter: isStreet,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': colorMatch(), 'line-width': glowWidth, 'line-blur': 6, 'line-opacity': 0.35 } },
    { id: id('street-core'), type: 'line', source: sourceId, filter: isStreet,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': colorMatch(), 'line-width': coreWidth } },
    // symbol-placement cannot be data-driven, so titles need two layers: 'label'
    // runs along streets, 'area-label' sits at the centre of areas.
    label(sourceId, id('label'), isStreet, 'line'),
    label(sourceId, id('area-label'), isArea, 'point'),
  ]
}

export function firstLabelLayerId(style) {
  return style.layers.find((l) => l.type === 'symbol')?.id
}
