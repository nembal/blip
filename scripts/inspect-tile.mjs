// Usage: node scripts/inspect-tile.mjs <z> <lng> <lat> [source-layer]
// Prints one JSON line per feature: { layer, geometryType, properties }.
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader as Pbf } from 'pbf'

const [z, lng, lat, only] = process.argv.slice(2)
if (!z || !lng || !lat) {
  console.error('usage: inspect-tile.mjs <z> <lng> <lat> [source-layer]')
  process.exit(1)
}
const Z = Number(z)
const n = 2 ** Z
const x = Math.floor(((Number(lng) + 180) / 360) * n)
const rad = (Number(lat) * Math.PI) / 180
const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n)

const tj = await (await fetch('https://tiles.openfreemap.org/planet')).json()
const url = tj.tiles[0].replace('{z}', Z).replace('{x}', x).replace('{y}', y)
const res = await fetch(url)
if (!res.ok) throw new Error(`${res.status} ${url}`)
const tile = new VectorTile(new Pbf(new Uint8Array(await res.arrayBuffer())))
const GEOM = ['Unknown', 'Point', 'LineString', 'Polygon']
for (const [name, layer] of Object.entries(tile.layers)) {
  if (only && name !== only) continue
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i)
    console.log(JSON.stringify({ layer: name, geometryType: GEOM[f.type], properties: f.properties }))
  }
}
