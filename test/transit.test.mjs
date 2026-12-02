import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { featureFilter } from '@maplibre/maplibre-gl-style-spec'
import { createStyle, palettes } from '../src/index.mjs'

// Real OpenFreeMap z14 transportation features around Siam (BTS skytrain on
// viaducts, MRT underground). Captured with scripts/inspect-tile.mjs.
const fixture = JSON.parse(readFileSync(new URL('./fixtures/bkk-siam-z14.json', import.meta.url), 'utf8'))

const toFeature = (f) => ({ type: f.geometryType === 'LineString' ? 2 : 3, properties: f.properties })
const draws = (layer, f, zoom = 14) => featureFilter(layer.filter, `layers[${layer.id}].filter`).filter({ zoom }, toFeature(f))

test('fixture is non-empty and holds both viaduct and tunnel transit', () => {
  assert.ok(fixture.some((f) => f.properties.brunnel === 'bridge'))
  assert.ok(fixture.some((f) => f.properties.brunnel === 'tunnel'))
})

test('every Siam rail-transit feature is drawn by a pink transit layer', () => {
  const style = createStyle()
  const pink = style.layers.filter((l) => l.id.startsWith('transit'))
  for (const f of fixture) {
    const hit = pink.some((l) => draws(l, f))
    assert.ok(hit, `not drawn: ${JSON.stringify(f.properties)}`)
  }
})

test('tunnels go to transit-tunnel only, everything else to transit only', () => {
  const style = createStyle()
  const solid = style.layers.find((l) => l.id === 'transit')
  const tunnel = style.layers.find((l) => l.id === 'transit-tunnel')
  assert.ok(solid && tunnel)
  for (const f of fixture) {
    const isTunnel = f.properties.brunnel === 'tunnel'
    assert.equal(draws(tunnel, f), isTunnel, JSON.stringify(f.properties))
    assert.equal(draws(solid, f), !isTunnel, JSON.stringify(f.properties))
  }
})

test('mainline rail stays on the rail layer, not pink', () => {
  const style = createStyle()
  const main = { geometryType: 'LineString', properties: { class: 'rail', subclass: 'rail', brunnel: 'bridge' } }
  assert.equal(draws(style.layers.find((l) => l.id === 'rail'), main), true)
  for (const l of style.layers.filter((l) => l.id.startsWith('transit'))) assert.equal(draws(l, main), false)
})

test('underground lines are solid, opaque and use transitTunnel', () => {
  const tunnel = createStyle().layers.find((l) => l.id === 'transit-tunnel')
  assert.equal(tunnel.paint['line-color'], palettes.day.transitTunnel)
  assert.equal(tunnel.paint['line-dasharray'], undefined)
  assert.equal(tunnel.paint['line-opacity'], undefined)
})

test('a custom palette without transitTunnel still works and falls back to transit', () => {
  const { transitTunnel, ...older } = palettes.day
  const tunnel = createStyle({ palette: older }).layers.find((l) => l.id === 'transit-tunnel')
  assert.equal(tunnel.paint['line-color'], older.transit)
})
