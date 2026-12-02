// Builds dist/blip-day.json and dist/blip-night.json from the palettes.
// Usage: node build.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { layers } from './src/layers.mjs'
import * as palettes from './src/palettes.mjs'

const TILES = 'https://tiles.openfreemap.org/planet'
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf'
const ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'

mkdirSync('dist', { recursive: true })

for (const [name, palette] of Object.entries(palettes)) {
  const style = {
    version: 8,
    name: `Blip ${name[0].toUpperCase()}${name.slice(1)}`,
    metadata: { 'blip:palette': name },
    sources: { openmaptiles: { type: 'vector', url: TILES, attribution: ATTRIBUTION } },
    glyphs: GLYPHS,
    layers: layers(palette),
  }
  writeFileSync(`dist/blip-${name}.json`, JSON.stringify(style, null, 2) + '\n')
  console.log(`dist/blip-${name}.json  ${style.layers.length} layers`)
}
