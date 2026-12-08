import { layers } from './layers.mjs'
import { palettes, PALETTE_KEYS, OPTIONAL_PALETTE_KEYS } from './palettes.mjs'

export { palettes, PALETTE_KEYS, OPTIONAL_PALETTE_KEYS }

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
  const missing = PALETTE_KEYS.filter((k) => !OPTIONAL_PALETTE_KEYS.includes(k) && !(k in palette))
  if (missing.length) throw new Error(`Palette is missing keys: ${missing.join(', ')}`)
  return ['custom', palette]
}

// 'night' when the palette's land is dark: the WCAG relative luminance of
// `land` is under 0.2 (alpha ignored). Built-in palettes say it by name. Hex
// (#rgb, #rgba, #rrggbb, #rrggbbaa), rgb()/rgba() and hsl()/hsla() are read;
// anything else (a CSS colour name) counts as day.
function rgbOf(color) {
  const c = typeof color === 'string' ? color.trim().toLowerCase() : ''
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(c)
  if (hex) {
    const h = hex[1].length <= 4 ? [...hex[1]].map((d) => d + d).join('') : hex[1]
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  }
  const fn = /^(rgba?|hsla?)\((.*)\)$/.exec(c)
  if (!fn) return null
  const parts = fn[2].replace(/\/.*$/, '').split(/[\s,]+/).filter(Boolean).slice(0, 3)
  if (parts.length < 3) return null
  if (fn[1].startsWith('rgb')) {
    const v = parts.map((p) => (p.endsWith('%') ? parseFloat(p) / 100 : parseFloat(p) / 255))
    return v.every(Number.isFinite) ? v.map((x) => Math.min(1, Math.max(0, x))) : null
  }
  const h = (((parseFloat(parts[0]) % 360) + 360) % 360) / 360
  const [s, l] = parts.slice(1).map((p) => Math.min(1, Math.max(0, parseFloat(p) / 100)))
  if (![h, s, l].every(Number.isFinite)) return null
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q
  const hue = (t) => {
    t = (t + 1) % 1
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p
  }
  return [hue(h + 1 / 3), hue(h), hue(h - 1 / 3)]
}
function themeOf(name, p) {
  if (name === 'day' || name === 'night') return name
  const rgb = rgbOf(p.land)
  if (!rgb) return 'day'
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.2 ? 'night' : 'day'
}

const DEFAULT_TILES = 'https://tiles.openfreemap.org/planet'

// MapLibre rejects a relative sprite URL, so a relative base (e.g. '/maps/blip/')
// is resolved against the page. Without a page (SSR, Node) it cannot be.
function resolveBase(base) {
  if (typeof base !== 'string') throw new Error(`base must be a string URL, got ${typeof base}`)
  let url
  try { url = new URL(base) } catch {
    const href = globalThis.location?.href
    if (!href) throw new Error(`base "${base}" is relative and there is no page location to resolve it against (server-side rendering or Node): pass an absolute URL, e.g. new URL("${base}", origin).href`)
    url = new URL(base, href)
  }
  const root = url.href
  return root.endsWith('/') ? root : `${root}/`
}

export function createStyle({
  palette = 'day',
  base = 'https://nembal.github.io/blip/dist/',
  tiles = DEFAULT_TILES,
  attribution,
  pois = 'transit',
  buildings3d = false,
} = {}) {
  const [name, p] = resolvePalette(palette)
  if (!POIS.includes(pois)) throw new Error(`Unknown pois value "${pois}" (expected ${POIS.join(', ')})`)
  if (typeof buildings3d !== 'boolean') throw new Error(`buildings3d must be a boolean, got "${buildings3d}"`)
  if (typeof tiles !== 'string' || tiles === '') throw new Error(`tiles must be a non-empty TileJSON URL string, got ${typeof tiles === 'string' ? '""' : typeof tiles}`)
  if (attribution !== undefined && typeof attribution !== 'string') throw new Error(`attribution must be a string, got ${typeof attribution}`)
  const root = resolveBase(base)
  // Custom tiles: without an explicit attribution, the provider's TileJSON supplies it.
  const credit = attribution ?? (tiles === DEFAULT_TILES ? ATTRIBUTION : undefined)
  const source = { type: 'vector', url: tiles }
  if (credit !== undefined) source.attribution = credit
  return {
    version: 8,
    name: `Blip ${name[0].toUpperCase()}${name.slice(1)}`,
    metadata: { 'blip:palette': name, 'blip:theme': themeOf(name, p), 'blip:base': root },
    sources: { openmaptiles: source },
    glyphs: `${root}fonts/{fontstack}/{range}.pbf`,
    sprite: `${root}sprites/blip`,
    layers: layers(p, { pois, buildings3d }),
  }
}
