import { layers } from './layers.mjs'
import { palettes, PALETTE_KEYS } from './palettes.mjs'

export { palettes, PALETTE_KEYS }

const ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'

const POIS = ['none', 'transit', 'all']

function resolvePalette(palette) {
  if (typeof palette === 'string') {
    if (!Object.hasOwn(palettes, palette)) throw new Error(`Unknown palette "${palette}" (expected ${Object.keys(palettes).join(', ')} or a palette object)`)
    return [palette, palettes[palette]]
  }
  if (!palette || typeof palette !== 'object') throw new Error('palette must be a name or a palette object')
  const missing = PALETTE_KEYS.filter((k) => !(k in palette))
  if (missing.length) throw new Error(`Palette is missing keys: ${missing.join(', ')}`)
  return ['custom', palette]
}

export function createStyle({
  palette = 'day',
  base = 'https://nembal.github.io/blip/dist/',
  tiles = 'https://tiles.openfreemap.org/planet',
  pois = 'transit',
  buildings3d = false,
  glyphs, // internal: full URL template override, removed once fonts ship
} = {}) {
  const [name, p] = resolvePalette(palette)
  if (!POIS.includes(pois)) throw new Error(`Unknown pois value "${pois}" (expected ${POIS.join(', ')})`)
  if (typeof buildings3d !== 'boolean') throw new Error(`buildings3d must be a boolean, got "${buildings3d}"`)
  const root = base.endsWith('/') ? base : `${base}/`
  return {
    version: 8,
    name: `Blip ${name[0].toUpperCase()}${name.slice(1)}`,
    metadata: { 'blip:palette': name },
    sources: { openmaptiles: { type: 'vector', url: tiles, attribution: ATTRIBUTION } },
    glyphs: glyphs ?? `${root}fonts/{fontstack}/{range}.pbf`,
    sprite: `${root}sprites/blip`,
    layers: layers(p, { pois, buildings3d }),
  }
}
