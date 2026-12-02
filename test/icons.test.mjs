import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FAMILIES, INK } from '../icons/families.mjs'
import { badgeSvg, loadGlyph, glyphExists } from '../icons/badge.mjs'

const readJson = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'))
const manifest = readJson('icons/manifest.json')

// Names the kit promises: hosts can rely on these.
const REQUIRED = [
  'restaurant', 'street-food', 'noodles', 'coffee', 'bakery', 'dessert', 'bar', 'cocktail', 'beer',
  'rooftop', 'club', 'live-music', 'temple', 'landmark', 'museum', 'viewpoint', 'park', 'market',
  'night-market', 'shop', 'mall', 'walk', 'massage', 'hotel', 'metro', 'train', 'boat', 'airport',
  'taxi', 'quest', 'quest-done', 'star', 'info', 'warning', 'atm', 'pharmacy', 'hospital', 'toilet',
]

test('manifest has the required names and at least 90 icons', () => {
  for (const n of REQUIRED) assert.ok(manifest[n], `missing ${n}`)
  assert.ok(Object.keys(manifest).length >= 90)
})
test('every entry names a real family and a real glyph', () => {
  const bad = Object.entries(manifest).filter(([, e]) => !FAMILIES[e.family] || !glyphExists(e.glyph))
  assert.deepEqual(bad.map(([n]) => n), [])
})
test('each family has at least five icons', () => {
  const count = Object.fromEntries(Object.keys(FAMILIES).map((f) => [f, 0]))
  for (const e of Object.values(manifest)) count[e.family]++
  const thin = Object.entries(count).filter(([, n]) => n < 5)
  assert.deepEqual(thin, [])
})
test('badgeSvg is a 40x44 svg with body, edge and glyph in INK', () => {
  const svg = badgeSvg({ glyphSvg: loadGlyph('coffee'), family: 'coffee' })
  assert.match(svg, /viewBox="0 0 40 44"/)
  assert.ok(svg.includes(FAMILIES.coffee.fill) && svg.includes(INK))
})
test('badgeSvg rejects an unknown family', () => assert.throws(() => badgeSvg({ glyphSvg: '<svg/>', family: 'nope' }), /nope/))
test('built sprite index covers the manifest at both ratios', () => {
  for (const f of ['blip.json', 'blip@2x.json']) {
    const idx = readJson(`dist/sprites/${f}`)
    assert.deepEqual(Object.keys(idx).sort(), Object.keys(manifest).sort())
  }
  assert.equal(readJson('dist/sprites/blip@2x.json').coffee.pixelRatio, 2)
})
test('built icon index lists every manifest entry sorted by name', () => {
  const idx = readJson('dist/icons/index.json')
  assert.deepEqual(idx.map((e) => e.name), Object.keys(manifest).sort())
  for (const { name, family } of idx) assert.equal(family, manifest[name].family)
})

test('dist/icons carries the Phosphor MIT notice and the CC0 frame line', () => {
  const text = readFileSync(new URL('../dist/icons/LICENSE.txt', import.meta.url), 'utf8')
  assert.match(text, /Copyright \(c\) 2023 Phosphor Icons/)
  assert.match(text, /Permission is hereby granted, free of charge/)
  assert.match(text, /badge frame.*CC0/i)
})
