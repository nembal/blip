// Builds dist/blip-day.json and dist/blip-night.json from the palettes.
// Usage: node build.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { createStyle, palettes } from './src/index.mjs'

mkdirSync('dist', { recursive: true })

for (const name of Object.keys(palettes)) {
  const style = createStyle({ palette: name })
  writeFileSync(`dist/blip-${name}.json`, JSON.stringify(style, null, 2) + '\n')
  console.log(`dist/blip-${name}.json  ${style.layers.length} layers`)
}
