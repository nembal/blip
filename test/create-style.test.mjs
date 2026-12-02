import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { createStyle, palettes, PALETTE_KEYS } from '../src/index.mjs'

test('default style validates', () => {
  assert.deepEqual(validateStyleMin(createStyle()), [])
})
test('night differs from day only in paint values', () => {
  const strip = (s) => s.layers.map(({ paint, ...rest }) => rest)
  assert.deepEqual(strip(createStyle({ palette: 'night' })), strip(createStyle({ palette: 'day' })))
})
test('palettes share exactly PALETTE_KEYS', () => {
  for (const p of Object.values(palettes)) assert.deepEqual(Object.keys(p).sort(), [...PALETTE_KEYS].sort())
})
test('custom palette missing a key throws naming it', () => {
  const { water, ...broken } = palettes.day
  assert.throws(() => createStyle({ palette: broken }), /water/)
})
test('unknown palette name throws', () => {
  assert.throws(() => createStyle({ palette: 'dusk' }), /dusk/)
})
test('unknown pois value throws naming it', () => {
  assert.throws(() => createStyle({ pois: 'bogus' }), /bogus/)
})
test('base with and without trailing slash give the same URLs', () => {
  const a = createStyle({ base: 'https://x.test/blip' }), b = createStyle({ base: 'https://x.test/blip/' })
  assert.equal(a.glyphs, 'https://x.test/blip/fonts/{fontstack}/{range}.pbf')
  assert.equal(a.sprite, 'https://x.test/blip/sprites/blip')
  assert.equal(a.glyphs, b.glyphs); assert.equal(a.sprite, b.sprite)
})
