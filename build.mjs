// Builds dist/blip-day.json and dist/blip-night.json from the palettes.
// Usage: node build.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { createStyle, palettes } from './src/index.mjs'

// Until fonts ship with the kit, keep the OpenFreeMap glyphs so labels render.
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf'

mkdirSync('dist', { recursive: true })

for (const name of Object.keys(palettes)) {
  const style = createStyle({ palette: name, glyphs: GLYPHS })
  writeFileSync(`dist/blip-${name}.json`, JSON.stringify(style, null, 2) + '\n')
  console.log(`dist/blip-${name}.json  ${style.layers.length} layers`)
}
