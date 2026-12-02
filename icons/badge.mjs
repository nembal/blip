// The Blip badge: a rounded-square sticker with a hard offset edge and a centred glyph.
// The frame is Blip's own (CC0); glyphs come from Phosphor Icons (MIT, see NOTICE.md).
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { FAMILIES, INK } from './families.mjs'

export const BADGE = { width: 40, height: 44 }

const GLYPH_DIR = fileURLToPath(new URL('../node_modules/@phosphor-icons/core/assets/fill/', import.meta.url))
const glyphPath = (name) => `${GLYPH_DIR}${name}-fill.svg`

export function glyphExists(name) {
  return typeof name === 'string' && existsSync(glyphPath(name))
}

/** Reads a Phosphor fill glyph by its base name, e.g. 'coffee' -> coffee-fill.svg. */
export function loadGlyph(name) {
  if (!glyphExists(name)) throw new Error(`Phosphor fill glyph not found: ${name}`)
  return readFileSync(glyphPath(name), 'utf8')
}

/** Builds the 40x44 badge SVG for one glyph in one family colour. */
export function badgeSvg({ glyphSvg, family }) {
  const fam = FAMILIES[family]
  if (!fam) throw new Error(`Unknown badge family "${family}". Known: ${Object.keys(FAMILIES).join(', ')}`)

  const viewBox = glyphSvg.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 256 256'
  const inner = glyphSvg
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/<svg[^>]*\/>\s*$/, '')
    .replace(/\s(fill|stroke)="(?!none)[^"]*"/g, '') // force every shape to inherit INK

  // Glyph box 22x22 centred on the body's centre (20, 20).
  return `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="44" viewBox="0 0 40 44">` +
    `<rect x="2" y="6" width="36" height="36" rx="9" fill="${INK}"/>` +
    `<rect x="2" y="2" width="36" height="36" rx="9" fill="${fam.fill}" stroke="${INK}" stroke-width="3"/>` +
    `<svg x="9" y="9" width="22" height="22" viewBox="${viewBox}" fill="${INK}">${inner}</svg>` +
    `</svg>\n`
}
