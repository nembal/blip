import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { FAMILIES, INK } from '../icons/families.mjs'
import { badgeSvg, loadGlyph, glyphExists, entryGlyphExists, loadEntryGlyph } from '../icons/badge.mjs'
import { poiIconFor } from '../src/poi-icons.mjs'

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
  const bad = Object.entries(manifest).filter(([, e]) => !FAMILIES[e.family] || !entryGlyphExists(e))
  assert.deepEqual(bad.map(([n]) => n), [])
})
test('every entry has exactly one of glyph (Phosphor) or svg (custom, under glyphs/)', () => {
  const bad = Object.entries(manifest).filter(([, e]) => ('glyph' in e) === ('svg' in e))
  assert.deepEqual(bad.map(([n]) => n), [])
  for (const [n, e] of Object.entries(manifest)) {
    if ('glyph' in e) assert.ok(glyphExists(e.glyph), `${n}: Phosphor glyph ${e.glyph}`)
    else assert.match(e.svg, /^glyphs\/[a-z0-9-]+\.svg$/, `${n}: svg path`)
  }
})
const customGlyphs = Object.entries(manifest).filter(([, e]) => 'svg' in e)
test('custom glyphs are safe, recolourable 256x256 SVGs', () => {
  assert.ok(customGlyphs.length >= 1)
  for (const [n, e] of customGlyphs) {
    const url = new URL(`../icons/${e.svg}`, import.meta.url)
    assert.ok(existsSync(url), `${n}: ${e.svg} exists`)
    const svg = readFileSync(url, 'utf8').trim()
    assert.match(svg, /^<svg\s[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*>[\s\S]*<\/svg>$/, `${n}: one svg element`)
    assert.equal(svg.match(/<svg\b/g).length, 1, `${n}: no nested svg`)
    assert.match(svg, /viewBox="0 0 256 256"/, `${n}: Phosphor grid`)
    assert.doesNotMatch(svg, /<script|<foreignObject|<image|<use\b|\bon\w+=/i, `${n}: no script, images or handlers`)
    assert.doesNotMatch(svg, /href=|url\(/i, `${n}: no external or internal references`)
    assert.doesNotMatch(svg, /<style|\sstyle=|\sclass=/i, `${n}: no styles that fight recolouring`)
    for (const [, v] of svg.matchAll(/\s(?:fill|stroke)="([^"]*)"/g)) assert.ok(['currentColor', 'none'].includes(v), `${n}: colour ${v}`)
    assert.doesNotMatch(svg, /stroke-width|opacity/, `${n}: solid fill shapes only, like Phosphor fill`)
    // Balanced tags: every opened element closes (a cheap well-formedness check).
    const opens = [...svg.matchAll(/<([a-zA-Z]+)\b[^>]*?(\/?)>/g)].filter((m) => !m[2]).map((m) => m[1])
    const closes = [...svg.matchAll(/<\/([a-zA-Z]+)>/g)].map((m) => m[1])
    assert.deepEqual(opens.sort(), closes.sort(), `${n}: balanced tags`)
    assert.ok(loadEntryGlyph(e).includes('<path'), `${n}: has shapes`)
  }
})
test('the stupa is a custom sight glyph, in the badge and the sprite', () => {
  assert.deepEqual(manifest.stupa, { family: 'sight', svg: 'glyphs/stupa.svg' })
  const svg = badgeSvg({ glyphSvg: loadEntryGlyph(manifest.stupa), family: 'sight' })
  assert.ok(svg.includes(FAMILIES.sight.fill))
  assert.doesNotMatch(svg, /currentColor/, 'the glyph inherits INK, not currentColor')
  assert.ok(readJson('dist/sprites/blip.json').stupa)
  assert.ok(existsSync(new URL('../dist/icons/stupa.svg', import.meta.url)))
})
test('126 icons; buddhist POIs get the stupa, other places of worship keep the temple', () => {
  assert.equal(Object.keys(manifest).length, 126)
  assert.equal(poiIconFor({ class: 'place_of_worship', subclass: 'buddhist' }), 'stupa')
  assert.equal(poiIconFor({ class: 'place_of_worship' }), 'temple')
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
  assert.match(text, /icons\/glyphs.*original.*MIT/is)
  assert.match(text, /stupa/)
})
test('NOTICE.md says the custom glyphs are Blip\'s own MIT work', () => {
  const text = readFileSync(new URL('../NOTICE.md', import.meta.url), 'utf8')
  assert.match(text, /icons\/glyphs/)
  assert.match(text, /stupa/)
})
