import test from 'node:test'
import assert from 'node:assert/strict'
import { featureFilter, validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { createStyle } from '../src/index.mjs'
import { highlightLayers, firstLabelLayerId, HIGHLIGHT_COLORS } from '../src/overlays.mjs'

test('returns the layers in order (five from the brief plus the area label), all on the given source', () => {
  const ls = highlightLayers('hl')
  assert.deepEqual(ls.map((l) => l.id), ['hl-area-fill', 'hl-area-edge', 'hl-street-glow', 'hl-street-core', 'hl-label', 'hl-area-label'])
  assert.ok(ls.every((l) => l.source === 'hl'))
})

test('idPrefix overrides the layer id prefix', () => {
  assert.equal(highlightLayers('hl', { idPrefix: 'x' })[0].id, 'x-area-fill')
})

test('a style with highlight layers validates', () => {
  const style = createStyle()
  style.sources.hl = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }
  style.layers.push(...highlightLayers('hl'))
  assert.deepEqual(validateStyleMin(style), [])
})

test('area layers match only areas, street layers only streets', () => {
  const ls = Object.fromEntries(highlightLayers('hl').map((l) => [l.id, l]))
  const draws = (id, kind, type) =>
    featureFilter(ls[id].filter, id).filter({ zoom: 14 }, { type, properties: { kind } })
  for (const id of ['hl-area-fill', 'hl-area-edge']) {
    assert.ok(draws(id, 'area', 3))
    assert.ok(!draws(id, 'street', 2))
  }
  for (const id of ['hl-street-glow', 'hl-street-core']) {
    assert.ok(draws(id, 'street', 2))
    assert.ok(!draws(id, 'area', 3))
  }
})

test('paint values follow the brief and colour is a data-driven match', () => {
  const ls = Object.fromEntries(highlightLayers('hl').map((l) => [l.id, l]))
  assert.equal(ls['hl-area-fill'].paint['fill-opacity'], 0.22)
  assert.equal(ls['hl-area-edge'].paint['line-width'], 3)
  assert.deepEqual(ls['hl-area-edge'].paint['line-dasharray'], [2, 1.5])
  assert.equal(ls['hl-street-glow'].paint['line-blur'], 6)
  assert.equal(ls['hl-street-glow'].paint['line-opacity'], 0.35)
  assert.equal(ls['hl-street-core'].layout['line-cap'], 'round')
  assert.deepEqual(ls['hl-label'].layout['text-font'], ['Nunito Black'])
  assert.equal(ls['hl-label'].layout['symbol-placement'], 'line')
  assert.equal(ls['hl-area-label'].layout['symbol-placement'], 'point')
  for (const [id, prop] of [['hl-area-fill', 'fill-color'], ['hl-street-core', 'line-color'], ['hl-street-glow', 'line-color']]) {
    const c = ls[id].paint[prop]
    assert.equal(c[0], 'match')
    assert.deepEqual(c[1], ['coalesce', ['get', 'color'], 'pink'])
  }
})

test('HIGHLIGHT_COLORS has the five keys as hex colours', () => {
  assert.deepEqual(Object.keys(HIGHLIGHT_COLORS).sort(), ['gold', 'mint', 'pink', 'sky', 'violet'])
  for (const v of Object.values(HIGHLIGHT_COLORS)) assert.match(v, /^#[0-9a-f]{6}$/i)
})

test('firstLabelLayerId finds a symbol layer in the built style', () => {
  const style = createStyle()
  const id = firstLabelLayerId(style)
  assert.equal(typeof id, 'string')
  assert.equal(style.layers.find((l) => l.id === id).type, 'symbol')
  assert.equal(firstLabelLayerId({ layers: [] }), undefined)
})

test('label layers need a non-empty title', () => {
  const ls = Object.fromEntries(highlightLayers('hl').map((l) => [l.id, l]))
  for (const [id, kind, type] of [['hl-label', 'street', 2], ['hl-area-label', 'area', 3]]) {
    const f = featureFilter(ls[id].filter, id)
    const draws = (properties) => f.filter({ zoom: 14 }, { type, properties })
    assert.ok(draws({ kind, title: 'Soi 11' }), `${id} draws a title`)
    assert.ok(!draws({ kind, title: '' }), `${id} skips an empty title`)
    assert.ok(!draws({ kind }), `${id} skips a missing title`)
  }
})
