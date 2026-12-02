import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { createStyle } from '../src/index.mjs'
import { POI_ICON } from '../src/poi-icons.mjs'

const manifest = JSON.parse(readFileSync(new URL('../icons/manifest.json', import.meta.url), 'utf8'))
const poiIds = (style) => style.layers.filter((l) => l['source-layer'] === 'poi').map((l) => l.id).sort()

test("pois 'none' draws nothing from the poi layer", () =>
  assert.equal(createStyle({ pois: 'none' }).layers.filter((l) => l['source-layer'] === 'poi').length, 0))
test("pois 'transit' is the default", () =>
  assert.deepEqual(poiIds(createStyle()), ['poi-transit']))
test("pois 'all' adds general POIs", () =>
  assert.deepEqual(poiIds(createStyle({ pois: 'all' })), ['poi-general', 'poi-transit']))
test('every icon POI_ICON names exists in the manifest', () => {
  for (const icon of new Set(Object.values(POI_ICON))) assert.ok(manifest[icon], icon)
})
test('all variants validate', () => {
  for (const pois of ['none', 'transit', 'all']) assert.deepEqual(validateStyleMin(createStyle({ pois })), [])
})
test('poi-transit is drawn above poi-general so stations are placed first', () => {
  const ids = createStyle({ pois: 'all' }).layers.map((l) => l.id)
  assert.ok(ids.indexOf('poi-transit') > ids.indexOf('poi-general'))
})
test('poi layers sort by rank', () => {
  for (const l of createStyle({ pois: 'all' }).layers.filter((l) => l['source-layer'] === 'poi'))
    assert.ok(l.layout['symbol-sort-key'], l.id)
})
test('poi layers sit below the place labels so neighbourhood names win collisions', () => {
  const ids = createStyle({ pois: 'all' }).layers.map((l) => l.id)
  const firstPlace = ids.findIndex((id) => id.startsWith('place-'))
  assert.ok(firstPlace > 0)
  for (const id of ['poi-general', 'poi-transit']) assert.ok(ids.indexOf(id) < firstPlace, `${id} before ${ids[firstPlace]}`)
})
