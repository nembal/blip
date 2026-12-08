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

// --- base: MapLibre only accepts an absolute sprite URL ---
const withLocation = (href, fn) => {
  const d = Object.getOwnPropertyDescriptor(globalThis, 'location')
  Object.defineProperty(globalThis, 'location', { value: { href }, configurable: true, writable: true })
  try { return fn() } finally { if (d) Object.defineProperty(globalThis, 'location', d); else delete globalThis.location }
}
test('a relative base resolves against the page location', () => {
  const s = withLocation('https://site.test/city/page', () => createStyle({ base: '/maps/blip/' }))
  assert.equal(s.sprite, 'https://site.test/maps/blip/sprites/blip')
  assert.equal(s.glyphs, 'https://site.test/maps/blip/fonts/{fontstack}/{range}.pbf')
  const r = withLocation('https://site.test/a/b/', () => createStyle({ base: '../dist' }))
  assert.equal(r.sprite, 'https://site.test/a/dist/sprites/blip')
})
test('a relative base without a page location (SSR, Node) throws naming it', () => {
  assert.equal(globalThis.location, undefined)
  assert.throws(() => createStyle({ base: '/maps/blip/' }), (e) => /"\/maps\/blip\/"/.test(e.message) && /absolute/.test(e.message))
})
test('a non-string base throws', () => {
  assert.throws(() => createStyle({ base: 42 }), /base must be a string/)
  assert.throws(() => createStyle({ base: new URL('https://x.test/') }), /base must be a string/)
})

// --- attribution follows the tile source ---
test('default tiles carry the OpenFreeMap attribution', () => {
  const a = createStyle().sources.openmaptiles.attribution
  assert.match(a, /OpenFreeMap/); assert.match(a, /OpenMapTiles/); assert.match(a, /OpenStreetMap/)
})
test('custom tiles without an attribution leave it to the provider TileJSON', () => {
  const src = createStyle({ tiles: 'https://tiles.example/planet.json' }).sources.openmaptiles
  assert.equal(src.url, 'https://tiles.example/planet.json')
  assert.ok(!('attribution' in src))
})
test('an explicit attribution is used as given', () => {
  assert.equal(createStyle({ tiles: 'https://t.example/x.json', attribution: '© Me' }).sources.openmaptiles.attribution, '© Me')
  assert.equal(createStyle({ attribution: '© Default tiles, mine' }).sources.openmaptiles.attribution, '© Default tiles, mine')
  assert.throws(() => createStyle({ attribution: 5 }), /attribution must be a string/)
})

test('tiles must be a non-empty string', () => {
  assert.throws(() => createStyle({ tiles: 5 }), /tiles must be a non-empty/)
  assert.throws(() => createStyle({ tiles: '' }), /tiles must be a non-empty/)
  assert.throws(() => createStyle({ tiles: null }), /tiles must be a non-empty/)
})

test('the style records its resolved base in metadata', () => {
  assert.equal(createStyle().metadata['blip:base'], 'https://nembal.github.io/blip/dist/')
  assert.equal(createStyle({ base: 'https://x.test/blip' }).metadata['blip:base'], 'https://x.test/blip/')
  assert.equal(createStyle({ palette: 'night' }).metadata['blip:palette'], 'night')
})

test("metadata['blip:theme'] says day or night, so helpers can match the map; a custom palette is judged by its land", () => {
  assert.equal(createStyle().metadata['blip:theme'], 'day')
  assert.equal(createStyle({ palette: 'night' }).metadata['blip:theme'], 'night')
  assert.equal(createStyle({ palette: { ...palettes.night, water: '#5b3f9c' } }).metadata['blip:theme'], 'night')
  assert.equal(createStyle({ palette: { ...palettes.day, land: '#f5f0e6' } }).metadata['blip:theme'], 'day')
  assert.equal(createStyle({ palette: { ...palettes.day, land: '#202020' } }).metadata['blip:theme'], 'night')
})
test('blip:theme reads hex (3, 4, 6, 8 digits), rgb()/rgba() and hsl()/hsla(); only a colour it cannot read (a CSS name) counts as day', () => {
  const theme = (land) => createStyle({ palette: { ...palettes.day, land } }).metadata['blip:theme']
  for (const dark of ['#123', '#123f', '#161a3dff', 'rgb(10, 10, 30)', 'rgba(10,10,30,0.9)', 'rgb(10 10 30 / 90%)', 'rgb(4%, 4%, 12%)', 'hsl(233, 47%, 16%)', 'hsla(233deg 47% 16% / 1)'])
    assert.equal(theme(dark), 'night', dark)
  for (const light of ['#c6cfd3', '#eee', 'rgb(198, 207, 211)', 'hsl(200, 12%, 80%)', 'HSL(0, 0%, 100%)'])
    assert.equal(theme(light), 'day', light)
  assert.equal(theme('navy'), 'day', 'CSS colour names are not parsed')
})
