import test from 'node:test'
import assert from 'node:assert/strict'
import { createStyle, palettes } from '../src/index.mjs'

// WCAG 2 relative luminance and contrast ratio of two #rrggbb colours.
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

for (const [name, p] of Object.entries(palettes)) {
  test(`${name}: labels readable`, () => assert.ok(contrast(p.label, p.labelHalo) >= 7))
  test(`${name}: water separates from land`, () => assert.ok(contrast(p.water, p.land) >= 1.5))
  test(`${name}: major roads separate from land`, () => assert.ok(contrast(p.roadMajor, p.land) >= 1.25))
  test(`${name}: major roads separate from buildings`, () => assert.ok(contrast(p.roadMajor, p.building) >= 2, contrast(p.roadMajor, p.building).toFixed(3)))
  test(`${name}: buildings separate from land`, () => assert.ok(contrast(p.building, p.land) >= 1.25))
  test(`${name}: underground metro stands out from land, streets and the overground line`, () => {
    assert.ok(contrast(p.transitTunnel, p.land) >= 2.5, contrast(p.transitTunnel, p.land).toFixed(3))
    assert.ok(contrast(p.transitTunnel, p.roadMinor) >= 2, contrast(p.transitTunnel, p.roadMinor).toFixed(3))
    assert.notEqual(p.transitTunnel, p.transit)
  })
  test(`${name}: landuse tints are distinct colours`, () =>
    assert.equal(new Set([p.land, p.residential, p.commercial, p.industrial, p.civic, p.green]).size, 6))
}

test('buildings3d adds an extrusion layer', () => {
  assert.ok(createStyle({ buildings3d: true }).layers.some((l) => l.type === 'fill-extrusion'))
  assert.ok(!createStyle().layers.some((l) => l.type === 'fill-extrusion'))
})
