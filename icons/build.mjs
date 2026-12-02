// Builds the badge set from icons/manifest.json:
//   dist/icons/<name>.svg       standalone badges (e.g. DOM markers)
//   dist/icons/index.json       [{ name, family }] sorted by name
//   dist/sprites/blip[.png|.json] and blip@2x[.png|.json]  MapLibre sprite sheets
//   dist/icons/LICENSE.txt      the Phosphor MIT notice (from NOTICE.md) + the CC0 frame line
// Usage: node icons/build.mjs
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { BADGE, badgeSvg, glyphExists, loadGlyph } from './badge.mjs'
import { FAMILIES } from './families.mjs'

const root = new URL('../', import.meta.url)
const out = (p) => new URL(p, root)
const manifest = JSON.parse(readFileSync(out('icons/manifest.json'), 'utf8'))
const names = Object.keys(manifest).sort()

const broken = names.filter((n) => !glyphExists(manifest[n].glyph) || !FAMILIES[manifest[n].family])
if (broken.length) {
  console.error('Missing glyph file or unknown family for:')
  for (const n of broken) console.error(`  ${n}: glyph "${manifest[n].glyph}", family "${manifest[n].family}"`)
  process.exit(1)
}

rmSync(out('dist/icons'), { recursive: true, force: true }) // drop badges removed from the manifest
mkdirSync(out('dist/icons'), { recursive: true })
mkdirSync(out('dist/sprites'), { recursive: true })

const svgs = {}
for (const n of names) {
  svgs[n] = badgeSvg({ glyphSvg: loadGlyph(manifest[n].glyph), family: manifest[n].family })
  writeFileSync(out(`dist/icons/${n}.svg`), svgs[n])
}
// The glyph licence travels with the files that contain the glyphs. NOTICE.md
// holds the one copy of the text: take the fenced block under "## Phosphor Icons".
const notice = readFileSync(out('NOTICE.md'), 'utf8')
const phosphor = notice.split('## Phosphor Icons')[1]?.match(/```\n([\s\S]*?)```/)?.[1]
if (!phosphor?.includes('Phosphor Icons')) { console.error('NOTICE.md: Phosphor MIT text not found'); process.exit(1) }
writeFileSync(out('dist/icons/LICENSE.txt'),
  'The icon glyphs in these badges (dist/icons/ and dist/sprites/) are from Phosphor Icons\n' +
  '(https://phosphoricons.com), used under the MIT License:\n\n' + phosphor + '\n' +
  'The badge frame artwork around each glyph is Blip\'s own and is dedicated to the public domain under CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/).\n')
writeFileSync(out('dist/icons/index.json'),
  JSON.stringify(names.map((name) => ({ name, family: manifest[name].family })), null, 2) + '\n')

const COLS = 10
for (const ratio of [1, 2]) {
  const w = BADGE.width * ratio, h = BADGE.height * ratio
  const rows = Math.ceil(names.length / COLS)
  const index = {}
  const layers = await Promise.all(names.map(async (n, i) => {
    const x = (i % COLS) * w, y = Math.floor(i / COLS) * h
    index[n] = { x, y, width: w, height: h, pixelRatio: ratio }
    const input = await sharp(Buffer.from(svgs[n]), { density: 72 * ratio }).resize(w, h).png().toBuffer()
    return { input, left: x, top: y }
  }))
  const suffix = ratio === 1 ? '' : `@${ratio}x`
  await sharp({ create: { width: COLS * w, height: rows * h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(layers).png().toFile(fileURLToPath(out(`dist/sprites/blip${suffix}.png`)))
  const ordered = Object.fromEntries(names.map((n) => [n, index[n]]))
  writeFileSync(out(`dist/sprites/blip${suffix}.json`), JSON.stringify(ordered, null, 2) + '\n')
  console.log(`dist/sprites/blip${suffix}.png  ${names.length} badges, ${COLS * w}x${rows * h}`)
}
