// Screenshot matrix: 5 cities x zooms 11, 13, 15, 17 x day/night = 40 frames,
// taken from the real demo with agent-browser, plus shots/index.html, a contact
// sheet to review them side by side. It shows the hosted styles
// (dist/blip-day.json and blip-night.json: transit badges, flat buildings), so
// pois=transit is pinned: the demo itself opens with all badges.
//
// Usage: node scripts/shots.mjs [demo-origin]   (default http://localhost:4173)
// Needs a static server on the repo root (npm run demo) and agent-browser on PATH.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const CITIES = [
  { name: 'Bangkok', c: [100.523, 13.744] },
  { name: 'Miami', c: [-80.1918, 25.7743] },
  { name: 'Budapest', c: [19.0465, 47.4979] },
  { name: 'Tokyo', c: [139.7671, 35.6812] },
  { name: 'Hallstatt', c: [13.6493, 47.5622] },
]
const ZOOMS = [11, 13, 15, 17]
const PALETTES = ['day', 'night']

const origin = (process.argv[2] || 'http://localhost:4173').replace(/\/$/, '')
const outDir = new URL('../shots/', import.meta.url)
mkdirSync(outDir, { recursive: true })

const ab = (...args) => execFileSync('agent-browser', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
// Resolves once the map has drawn every tile it needs (or after 20 s).
const WAIT_IDLE = `new Promise((done) => {
  const t0 = Date.now()
  const check = () => (window.map && map.loaded() && map.areTilesLoaded()) || Date.now() - t0 > 20000
    ? setTimeout(() => done(window.map ? map.areTilesLoaded() : false), 600) : setTimeout(check, 250)
  check()
})`

const slug = (s) => s.toLowerCase()
const frames = []
ab('set', 'viewport', '1200', '800')
for (const city of CITIES) {
  for (const zoom of ZOOMS) {
    for (const palette of PALETTES) {
      const file = `${slug(city.name)}-z${zoom}-${palette}.png`
      const url = `${origin}/demo/index.html?style=${palette}&c=${city.c.join(',')}&z=${zoom}&pois=transit&ui=0`
      ab('open', url)
      const settled = ab('eval', WAIT_IDLE) === 'true'
      ab('screenshot', fileURLToPath(new URL(file, outDir)))
      const errors = ab('errors')
      frames.push({ city: city.name, zoom, palette, file, url, settled, errors })
      console.log(`${file}${settled ? '' : '  (tiles still loading)'}${frames.at(-1).errors ? `  errors: ${errors}` : ''}`)
    }
  }
}
ab('close')

const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])
const cell = (f) => `<figure><a href="${esc(f.url)}"><img src="${f.file}" alt="${f.city} z${f.zoom} ${f.palette}" loading="lazy"></a>
  <figcaption>z${f.zoom} ${f.palette}${f.settled ? '' : ' · tiles still loading'}${f.errors ? ` · <b>${esc(f.errors)}</b>` : ''}</figcaption></figure>`
const rows = CITIES.map((city) => `<section><h2>${city.name} <small>${city.c.join(', ')}</small></h2>
<div class="grid">${frames.filter((f) => f.city === city.name).map(cell).join('\n')}</div></section>`).join('\n')

writeFileSync(new URL('index.html', outDir), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Blip screenshot matrix</title>
<style>
  body { margin: 0; padding: 16px; font: 14px/1.3 system-ui, sans-serif; background: #1d1424; color: #fff; }
  h1 { margin: 0 0 4px; } h2 { margin: 24px 0 8px; } small { color: #b9a6c0; font-weight: 400; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 8px; }
  figure { margin: 0; } img { width: 100%; display: block; border-radius: 6px; }
  figcaption { padding: 4px 0; color: #d9c8de; } b { color: #ff9a8f; }
</style></head><body>
<h1>Blip screenshot matrix</h1>
<p>${frames.length} frames, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC, from ${esc(origin)}. Click a frame to open it live.</p>
${rows}
</body></html>
`)
console.log(`\n${frames.length} frames -> ${fileURLToPath(new URL('index.html', outDir))}`)
