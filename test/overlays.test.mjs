import test from 'node:test'
import assert from 'node:assert/strict'
import { createExpression, featureFilter, latest, validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { createStyle } from '../src/index.mjs'
import { highlightLayers, firstLabelLayerId, HIGHLIGHT_COLORS } from '../src/overlays.mjs'

test('returns seven layers in order, the area glow under the area edge, all on the given source', () => {
  const ls = highlightLayers('hl')
  assert.deepEqual(ls.map((l) => l.id), ['hl-area-fill', 'hl-area-glow', 'hl-area-edge', 'hl-street-glow', 'hl-street-core', 'hl-label', 'hl-area-label'])
  assert.ok(ls.every((l) => l.source === 'hl'))
  assert.deepEqual(highlightLayers('hl', { style: 'clean' }), ls, "'clean' is the default")
})

test("style: 'sketch' adds a traced second stroke over the area edge and the street core: nine layers", () => {
  const ls = highlightLayers('hl', { style: 'sketch' })
  assert.deepEqual(ls.map((l) => l.id), ['hl-area-fill', 'hl-area-glow', 'hl-area-edge', 'hl-area-trace',
    'hl-street-glow', 'hl-street-core', 'hl-street-trace', 'hl-label', 'hl-area-label'])
  const by = Object.fromEntries(ls.map((l) => [l.id, l]))
  assert.equal(by['hl-area-edge'].paint['line-dasharray'], undefined, 'a solid inked line, no dash')
  for (const id of ['hl-area-trace', 'hl-street-trace']) {
    const p = by[id].paint
    assert.equal(by[id].type, 'line')
    assert.ok(typeof p['line-offset'] === 'number' && p['line-offset'] >= 1 && p['line-offset'] <= 3, `${id} offset`)
    assert.ok(typeof p['line-opacity'] === 'number' && p['line-opacity'] > 0.3 && p['line-opacity'] < 1, `${id} translucent`)
    assert.equal(p['line-dasharray'], undefined)
  }
  assert.ok(by['hl-area-trace'].paint['line-width'] < 3, 'the trace is thinner than the edge')
  assert.throws(() => highlightLayers('hl', { style: 'scribble' }), /style/)
})

const ACTIVE = ['any', ['boolean', ['feature-state', 'hover'], false], ['boolean', ['feature-state', 'selected'], false]]
// Evaluates a paint value for a feature in a given state.
const paintAt = (layer, prop, state, zoom = 14) => {
  const spec = latest[`paint_${layer.type}`][prop]
  const e = createExpression(layer.paint[prop], spec)
  assert.equal(e.result, 'success', `${layer.id} ${prop}: ${JSON.stringify(e.value)}`)
  return e.value.evaluate({ zoom }, { type: 2, properties: { kind: 'area', color: 'pink' } }, state)
}
const has = (v, needle) => JSON.stringify(v).includes(JSON.stringify(needle))

test('hover or selected (feature-state) lights an area up: fill, edge, glow; and a street: glow, core', () => {
  for (const style of ['clean', 'sketch']) {
    const ls = Object.fromEntries(highlightLayers('hl', { style }).map((l) => [l.id, l]))
    const checks = [
      ['hl-area-fill', 'fill-opacity', 0.22, 0.42],
      ['hl-area-edge', 'line-width', 3, 5],
      ['hl-area-glow', 'line-opacity', 0, 0.55],
      ['hl-street-glow', 'line-opacity', 0.35, 0.7],
    ]
    for (const [id, prop, off, on] of checks) {
      assert.ok(has(ls[id].paint[prop], ACTIVE), `${style} ${id} ${prop} reads hover and selected`)
      assert.equal(paintAt(ls[id], prop, {}), off, `${style} ${id} ${prop} normally`)
      assert.equal(paintAt(ls[id], prop, { hover: true }), on, `${style} ${id} ${prop} on hover`)
      assert.equal(paintAt(ls[id], prop, { selected: true }), on, `${style} ${id} ${prop} when selected`)
    }
    const core = ls['hl-street-core']
    assert.ok(paintAt(core, 'line-width', { hover: true }) > paintAt(core, 'line-width', {}), `${style} core widens`)
    const glow = ls['hl-area-glow']
    assert.ok(glow.paint['line-blur'] >= 4 && paintAt(glow, 'line-width', {}) >= 8, 'the glow is wide and blurred')
    assert.ok(has(glow.paint['line-color'], ['get', 'color']), 'the glow takes the feature colour')
  }
})

test('emphasis changes ease over a short transition', () => {
  const ls = Object.fromEntries(highlightLayers('hl').map((l) => [l.id, l]))
  for (const [id, prop] of [['hl-area-fill', 'fill-opacity'], ['hl-area-glow', 'line-opacity'], ['hl-street-glow', 'line-opacity']]) {
    const t = ls[id].paint[`${prop}-transition`]
    assert.ok(t && t.duration > 0 && t.duration <= 200, `${id} ${prop}-transition`)
  }
})

test('both styles validate in a full style', () => {
  for (const style of ['clean', 'sketch']) {
    const s = createStyle()
    s.sources.hl = { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, promoteId: 'id' }
    s.layers.push(...highlightLayers('hl', { style }))
    assert.deepEqual(validateStyleMin(s), [], style)
  }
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
  for (const id of ['hl-area-fill', 'hl-area-glow', 'hl-area-edge']) {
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
  assert.equal(paintAt(ls['hl-area-fill'], 'fill-opacity', {}), 0.22)
  assert.equal(paintAt(ls['hl-area-edge'], 'line-width', {}), 3)
  assert.deepEqual(ls['hl-area-edge'].paint['line-dasharray'], [2, 1.5])
  assert.equal(ls['hl-street-glow'].paint['line-blur'], 6)
  assert.equal(paintAt(ls['hl-street-glow'], 'line-opacity', {}), 0.35)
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

// --- fix round 1 ---
test('the sketch trace is a visible second pass, and may come from its own (re-sketched) source', () => {
  const by = Object.fromEntries(highlightLayers('hl', { style: 'sketch' }).map((l) => [l.id, l]))
  const t = by['hl-area-trace'].paint
  assert.ok(t['line-width'] >= 1.5 && t['line-opacity'] >= 0.7, 'strong enough to read as ink')
  assert.equal(by['hl-area-trace'].source, 'hl')
  const two = Object.fromEntries(highlightLayers('hl', { style: 'sketch', traceSource: 'hl-pass2' }).map((l) => [l.id, l]))
  assert.equal(two['hl-area-trace'].source, 'hl-pass2')
  assert.equal(two['hl-street-trace'].source, 'hl-pass2')
  for (const id of ['hl-area-fill', 'hl-area-edge', 'hl-street-core', 'hl-area-label']) assert.equal(two[id].source, 'hl')
  const s = createStyle()
  s.sources.hl = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }
  s.sources['hl-pass2'] = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }
  s.layers.push(...highlightLayers('hl', { style: 'sketch', traceSource: 'hl-pass2' }))
  assert.deepEqual(validateStyleMin(s), [])
})

test('area labels have a dark ink halo, so a gold title reads on a gold area, day and night', async () => {
  const { highlightInk } = await import('../src/palettes.mjs')
  assert.match(highlightInk, /^#[0-9a-f]{6}$/i)
  for (const style of ['clean', 'sketch']) {
    const l = highlightLayers('hl', { style }).find((x) => x.id === 'hl-area-label')
    assert.equal(l.paint['text-halo-color'], highlightInk)
    assert.ok(l.paint['text-halo-width'] >= 2)
  }
})

// --- keepOverlays: switch Blip options with a diffed setStyle and keep your own layers ---
test('keepOverlays carries your sources and layers into the next Blip style, in place', async () => {
  const { keepOverlays } = await import('../src/overlays.mjs')
  const { createStyle } = await import('../src/index.mjs')
  const prev = createStyle({ pois: 'all' })
  const hl = { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, promoteId: 'id' }
  prev.sources = { ...prev.sources, hl, 'hl-pass2': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }
  const mine = highlightLayers('hl', { style: 'sketch', traceSource: 'hl-pass2' })
  const at = prev.layers.findIndex((l) => l.id === firstLabelLayerId(prev))
  prev.layers.splice(at, 0, ...mine)
  const next = createStyle({ palette: 'night', pois: 'transit' })
  const out = keepOverlays(prev, next)
  assert.deepEqual(Object.keys(out.sources), ['openmaptiles', 'hl', 'hl-pass2'])
  assert.equal(out.sources.hl, hl)
  const ids = out.layers.map((l) => l.id)
  assert.ok(!ids.includes('poi-general'), "Blip's own layers follow the next style, not the previous one")
  const first = ids.indexOf(mine[0].id)
  assert.deepEqual(ids.slice(first, first + mine.length), mine.map((l) => l.id), 'kept together, in order')
  assert.equal(ids[first + mine.length], firstLabelLayerId(next), 'still under the labels')
  assert.equal(out.metadata['blip:palette'], 'night')
  assert.equal(next.layers.length, createStyle({ palette: 'night', pois: 'transit' }).layers.length, 'next is not changed')
})
test('keepOverlays without a previous style, or with nothing of yours, returns the next style as it is', async () => {
  const { keepOverlays } = await import('../src/overlays.mjs')
  const { createStyle } = await import('../src/index.mjs')
  const next = createStyle()
  assert.equal(keepOverlays(undefined, next), next)
  assert.deepEqual(keepOverlays(createStyle({ palette: 'night' }), next), next)
})
test('keepOverlays: a kept layer whose Blip neighbour is gone goes before the next Blip layer that remains; one on a Blip source is dropped', async () => {
  const { keepOverlays } = await import('../src/overlays.mjs')
  const { createStyle } = await import('../src/index.mjs')
  const prev = createStyle({ pois: 'all' })
  prev.sources.mine = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }
  const at = prev.layers.findIndex((l) => l.id === 'poi-general')
  prev.layers.splice(at + 1, 0, { id: 'dots', type: 'circle', source: 'mine' })
  prev.layers.push({ id: 'my-osm-names', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi' })
  const out = keepOverlays(prev, createStyle({ pois: 'none' }))
  const ids = out.layers.map((l) => l.id)
  assert.ok(ids.includes('dots'))
  assert.ok(!ids.includes('my-osm-names'), 'a layer on the Blip tile source belongs to the style: it is not carried')
  assert.equal(ids[ids.indexOf('dots') + 1], 'place-neighbourhood')
})
test('keepOverlays: a kept layer whose id is taken in the next style is skipped (the next style wins), so the result validates', async () => {
  const { keepOverlays } = await import('../src/overlays.mjs')
  const prev = createStyle()
  prev.sources.mine = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }
  prev.layers.push({ id: 'water', type: 'fill', source: 'mine' }, { id: 'my-dots', type: 'circle', source: 'mine' })
  const out = keepOverlays(prev, createStyle({ palette: 'night' }))
  const ids = out.layers.map((l) => l.id)
  assert.equal(ids.filter((id) => id === 'water').length, 1)
  assert.equal(out.layers.find((l) => l.id === 'water').source, 'openmaptiles', "Blip's water, not the host's")
  assert.ok(ids.includes('my-dots'))
  assert.deepEqual(validateStyleMin(out), [])
})
test('keepOverlays keeps host layers without a source (e.g. a sky-tint background) unless the next style has that id', async () => {
  const { keepOverlays } = await import('../src/overlays.mjs')
  const prev = createStyle()
  prev.layers.splice(1, 0, { id: 'tint', type: 'background', paint: { 'background-color': '#000', 'background-opacity': 0.1 } })
  const out = keepOverlays(prev, createStyle({ palette: 'night' }))
  const ids = out.layers.map((l) => l.id)
  assert.equal(ids[1], 'tint', 'back after the Blip background, where it was')
  assert.equal(ids.filter((id) => id === 'background').length, 1)
  assert.deepEqual(validateStyleMin(out), [])
})
