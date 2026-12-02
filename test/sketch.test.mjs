import test from 'node:test'
import assert from 'node:assert/strict'
import { sketch } from '../src/sketch.mjs'

// --- metres, the way the tests measure them (independent of the module) ---
const M = 111320
const toXY = (lat0) => ([lng, lat]) => [lng * M * Math.cos((lat0 * Math.PI) / 180), lat * M]
const segDist = ([px, py], [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}
// Largest distance from any output point to the original line (nearest segment), in metres.
const maxDisplacement = (orig, out, lat0) => {
  const f = toXY(lat0), o = orig.map(f)
  let max = 0
  for (const p of out.map(f)) {
    let d = Infinity
    for (let i = 0; i < o.length - 1; i++) d = Math.min(d, segDist(p, o[i], o[i + 1]))
    max = Math.max(max, d)
  }
  return max
}
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
const segsCross = (a, b, c, d) => {
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d)
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
}
// O(n²): does any pair of non-adjacent edges of a closed ring cross?
const selfIntersects = (ring) => {
  const n = ring.length - 1
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue
    if (segsCross(ring[i], ring[i + 1], ring[j], ring[j + 1])) return true
  }
  return false
}

// A square `side` metres across at Bangkok's latitude.
const LAT = 13.74, LNG = 100.51
const square = (side) => {
  const dLat = side / M, dLng = side / (M * Math.cos((LAT * Math.PI) / 180))
  return [[LNG, LAT], [LNG + dLng, LAT], [LNG + dLng, LAT + dLat], [LNG, LAT + dLat], [LNG, LAT]]
}
const area = (ring, props = { kind: 'area', title: 'Chinatown' }, id) =>
  ({ type: 'Feature', ...(id !== undefined && { id }), properties: props, geometry: { type: 'Polygon', coordinates: [ring] } })
// An irregular 30-vertex district about 1 km across (a fixed, star-shaped outline).
const district = (() => {
  const r = [520, 610, 480, 700, 650, 560, 430, 470, 600, 690, 640, 520, 450, 500, 580,
    660, 700, 610, 540, 420, 460, 530, 620, 690, 600, 500, 440, 520, 610, 560]
  const ring = r.map((m, i) => {
    const a = (i / r.length) * 2 * Math.PI
    return [LNG + (m * Math.cos(a)) / (M * Math.cos((LAT * Math.PI) / 180)), LAT + (m * Math.sin(a)) / M]
  })
  return [...ring, ring[0]]
})()
const street = {
  type: 'Feature', id: 'song-wat', properties: { kind: 'street', title: 'Song Wat Road' },
  geometry: { type: 'LineString', coordinates: [[100.5079, 13.7377], [100.5102, 13.7385], [100.5131, 13.7394], [100.5158, 13.7400]] },
}

test('the same input and seed give identical output; another seed gives another wobble', () => {
  const f = area(square(1000))
  assert.deepEqual(sketch(f, { seed: 7 }), sketch(f, { seed: 7 }))
  assert.notDeepEqual(sketch(f, { seed: 7 }), sketch(f, { seed: 8 }))
})

test('without a seed the wobble comes from id, properties.id or properties.title', () => {
  const ring = square(1000)
  const a = sketch(area(ring, { kind: 'area', title: 'A' }))
  assert.deepEqual(a, sketch(area(ring, { kind: 'area', title: 'A' })), 'stable across calls')
  assert.notDeepEqual(a.geometry, sketch(area(ring, { kind: 'area', title: 'B' })).geometry, 'title seeds it')
  assert.notDeepEqual(sketch(area(ring, { kind: 'area' }, 'x')).geometry, sketch(area(ring, { kind: 'area' }, 'y')).geometry, 'id seeds it')
  assert.notDeepEqual(sketch(area(ring, { kind: 'area', id: 'p' })).geometry, sketch(area(ring, { kind: 'area', id: 'q' })).geometry, 'properties.id seeds it')
})

test('the input is never mutated', () => {
  const f = area(square(1000))
  const fc = { type: 'FeatureCollection', features: [f, structuredClone(street)] }
  const before = structuredClone(fc)
  sketch(fc)
  sketch(f)
  sketch(f.geometry)
  assert.deepEqual(fc, before)
})

test('rings stay closed; multipolygon parts are sketched, holes are kept', () => {
  const outer = square(1000), hole = square(300).map(([x, y]) => [x + 0.002, y + 0.002])
  const g = sketch({ type: 'MultiPolygon', coordinates: [[outer, hole], [square(400).map(([x, y]) => [x + 0.02, y])]] }, { seed: 1 })
  assert.equal(g.type, 'MultiPolygon')
  assert.equal(g.coordinates.length, 2)
  assert.equal(g.coordinates[0].length, 2)
  for (const poly of g.coordinates) for (const ring of poly) assert.deepEqual(ring[0], ring.at(-1))
  assert.ok(g.coordinates[0][0].length > 5 && g.coordinates[1][0].length > 5, 'outer rings sketched')
  assert.deepEqual(g.coordinates[0][1], hole, 'the hole is kept')
})

test('line endpoints stay put, and the line is densified and smoothed', () => {
  const s = sketch(street)
  const [a, b] = [street.geometry.coordinates[0], street.geometry.coordinates.at(-1)]
  assert.deepEqual(s.geometry.coordinates[0], a)
  assert.deepEqual(s.geometry.coordinates.at(-1), b)
  assert.ok(s.geometry.coordinates.length > street.geometry.coordinates.length * 4)
  const multi = sketch({ type: 'MultiLineString', coordinates: [street.geometry.coordinates, street.geometry.coordinates.slice(0, 2)] })
  for (const [i, line] of multi.coordinates.entries()) {
    const orig = i === 0 ? street.geometry.coordinates : street.geometry.coordinates.slice(0, 2)
    assert.deepEqual([line[0], line.at(-1)], [orig[0], orig.at(-1)])
  }
})

test('point count grows with densify: a smaller spacing gives more points', () => {
  const f = area(square(1000))
  const n = (spacing) => sketch(f, { spacing, seed: 1 }).geometry.coordinates[0].length
  assert.ok(n(25) > 5 * 4, `${n(25)} points`)
  assert.ok(n(10) > n(25))
  assert.ok(n(25) > n(100))
})

test('the wobble stays within about the amplitude of the original outline', () => {
  for (const amplitude of [5, 10, 20]) {
    for (const seed of [1, 2, 3, 4, 5]) {
      const ring = sketch(area(square(1000)), { amplitude, seed }).geometry.coordinates[0]
      const d = maxDisplacement(square(1000), ring, LAT)
      assert.ok(d <= amplitude * 1.2, `amplitude ${amplitude}, seed ${seed}: ${d.toFixed(2)} m`)
      assert.ok(d >= amplitude * 0.4, `amplitude ${amplitude}, seed ${seed}: visibly wobbles (${d.toFixed(2)} m)`)
    }
    const line = sketch(street, { amplitude }).geometry.coordinates
    assert.ok(maxDisplacement(street.geometry.coordinates, line, LAT) <= amplitude * 1.2)
  }
})

test('the amplitude is clamped to 15 % of a small ring\'s shortest side', () => {
  const tiny = area(square(20)) // a shrine: 3 m of wobble at most
  assert.deepEqual(sketch(tiny, { amplitude: 10, seed: 3 }), sketch(tiny, { amplitude: 3, seed: 3 }))
  assert.notDeepEqual(sketch(tiny, { amplitude: 2, seed: 3 }), sketch(tiny, { amplitude: 3, seed: 3 }))
  const ring = sketch(tiny, { seed: 3 }).geometry.coordinates[0]
  assert.ok(maxDisplacement(square(20), ring, LAT) <= 3 * 1.2)
  assert.ok(!selfIntersects(ring))
})

test('no self-intersection at the default settings: a 1 km square, an 80 m square and a 30-vertex district', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    for (const ring of [square(1000), square(80), district]) {
      const out = sketch(area(ring), { seed }).geometry.coordinates[0]
      assert.ok(!selfIntersects(out), `seed ${seed}, ${ring.length} vertices`)
    }
  }
})

test('other geometry types pass through unchanged; properties and ids are kept', () => {
  const point = { type: 'Feature', id: 3, properties: { kind: 'pin' }, geometry: { type: 'Point', coordinates: [100.5, 13.7] } }
  assert.deepEqual(sketch(point), point)
  const mp = { type: 'MultiPoint', coordinates: [[1, 2], [3, 4]] }
  assert.deepEqual(sketch(mp), mp)
  const nul = { type: 'Feature', properties: { a: 1 }, geometry: null }
  assert.deepEqual(sketch(nul), nul)
  const s = sketch(street)
  assert.equal(s.id, 'song-wat')
  assert.deepEqual(s.properties, street.properties)
  assert.notEqual(s.properties, street.properties, 'a copy, not the same object')
})

test('accepts a FeatureCollection, a Feature or a bare Geometry and returns the same shape', () => {
  const fc = sketch({ type: 'FeatureCollection', features: [area(square(500)), street] })
  assert.equal(fc.type, 'FeatureCollection')
  assert.equal(fc.features.length, 2)
  assert.equal(fc.features[0].geometry.type, 'Polygon')
  assert.equal(sketch(area(square(500))).type, 'Feature')
  const g = sketch(street.geometry, { seed: 1 })
  assert.equal(g.type, 'LineString')
  assert.ok(g.coordinates.length > 4)
  const gc = sketch({ type: 'GeometryCollection', geometries: [street.geometry] })
  assert.equal(gc.type, 'GeometryCollection')
  assert.ok(gc.geometries[0].coordinates.length > 4)
})

test('coordinates are rounded to 6 decimals', () => {
  for (const [x, y] of sketch(area(district)).geometry.coordinates[0]) {
    assert.equal(x, Number(x.toFixed(6)))
    assert.equal(y, Number(y.toFixed(6)))
  }
})

test('smoothing: 0 skips Chaikin; each round roughly doubles the points', () => {
  const n = (smoothing) => sketch(area(square(1000)), { smoothing, seed: 1 }).geometry.coordinates[0].length
  assert.ok(n(1) > n(0) * 1.8)
  assert.ok(n(2) > n(1) * 1.8)
})

test('bad options throw', () => {
  const f = area(square(100))
  assert.throws(() => sketch(f, { amplitude: -1 }), /amplitude/)
  assert.throws(() => sketch(f, { spacing: 0 }), /spacing/)
  assert.throws(() => sketch(f, { smoothing: 1.5 }), /smoothing/)
  assert.throws(() => sketch(null), TypeError)
})

// --- fix round 1 ---
const countPoints = (g) => JSON.stringify(g.coordinates).split('],[').length

test('a ring across the antimeridian stays small: longitudes are unwrapped before projecting', () => {
  const d = 100 / (M * Math.cos((LAT * Math.PI) / 180)) // 100 m
  const ring = [[180 - d, LAT], [-180 + d, LAT], [-180 + d, LAT + 0.0018], [180 - d, LAT + 0.0018], [180 - d, LAT]]
  const t0 = Date.now()
  const out = sketch({ type: 'Polygon', coordinates: [ring] }, { seed: 1 }).coordinates[0]
  assert.ok(Date.now() - t0 < 1000)
  assert.ok(out.length < 400, `${out.length} points`)
  assert.deepEqual(out[0], out.at(-1))
  for (let i = 1; i < out.length; i++) assert.ok(Math.abs(out[i][0] - out[i - 1][0]) < 0.01, 'no jump across the world')
  const line = sketch({ type: 'LineString', coordinates: [[179.999, LAT], [-179.999, LAT]] }).coordinates
  assert.ok(line.length < 100, `${line.length} points`)
  assert.deepEqual(line[0], [179.999, LAT])
})

test('points per path are capped: densify never makes more than 5000 before smoothing', () => {
  const big = square(2_000_000) // 8000 km of perimeter: 320 000 points at 25 m
  assert.ok(countPoints(sketch({ type: 'Polygon', coordinates: [big] }, { smoothing: 0, seed: 1 })) <= 5000 + 5)
  assert.ok(countPoints(sketch({ type: 'Polygon', coordinates: [big] }, { seed: 1 })) <= 4 * (5000 + 5))
})

test('the amplitude clamp is rotation-invariant: a 6 m wide diagonal 1 km strip never self-intersects', () => {
  const c = Math.cos((LAT * Math.PI) / 180)
  const p = ([e, n]) => [LNG + e / (M * c), LAT + n / M]
  const L = 1000 / Math.SQRT2, w = 3 / Math.SQRT2 // along the diagonal, 6 m across
  const strip = [[-w, w], [L - w, L + w], [L + w, L - w], [w, -w], [-w, w]].map(p)
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const out = sketch(area(strip), { seed }).geometry.coordinates[0]
    assert.ok(!selfIntersects(out), `seed ${seed}`)
  }
})

test('polygon holes are copied through, not wobbled', () => {
  const hole = square(300).map(([x, y]) => [x + 0.002, y + 0.002])
  const g = sketch({ type: 'Polygon', coordinates: [square(1000), hole] }, { seed: 1 })
  assert.deepEqual(g.coordinates[1], hole)
  assert.notEqual(g.coordinates[1], hole, 'a copy')
  assert.ok(g.coordinates[0].length > 100)
})

test('bbox is dropped from the output, and short paths are copies', () => {
  const f = { ...area(square(500)), bbox: [0, 0, 1, 1] }
  f.geometry = { ...f.geometry, bbox: [0, 0, 1, 1] }
  const fc = sketch({ type: 'FeatureCollection', bbox: [0, 0, 1, 1], features: [f] })
  assert.equal('bbox' in fc, false)
  assert.equal('bbox' in fc.features[0], false)
  assert.equal('bbox' in fc.features[0].geometry, false)
  const one = { type: 'LineString', coordinates: [[1, 2]] }
  const out = sketch(one)
  assert.deepEqual(out.coordinates, [[1, 2]])
  assert.notEqual(out.coordinates, one.coordinates)
  assert.notEqual(out.coordinates[0], one.coordinates[0])
})

test('the default amplitude is 16 m', () => {
  const f = area(square(1000))
  assert.deepEqual(sketch(f, { seed: 2 }), sketch(f, { seed: 2, amplitude: 16 }))
  const d = maxDisplacement(square(1000), sketch(f, { seed: 2 }).geometry.coordinates[0], LAT)
  assert.ok(d > 10 && d <= 16 * 1.2, `${d.toFixed(1)} m`)
})

test('pass: 2 is a second hand: the same line, retraced a few metres off, still deterministic', () => {
  const f = area(square(1000), { kind: 'area', title: 'Chinatown' })
  const one = sketch(f).geometry.coordinates[0], two = sketch(f, { pass: 2 }).geometry.coordinates[0]
  assert.deepEqual(sketch(f, { pass: 2 }), sketch(f, { pass: 2 }))
  assert.notDeepEqual(one, two)
  assert.equal(one.length, two.length)
  const f2 = toXY(LAT)
  const gaps = one.map((p, i) => Math.hypot(...f2(p).map((v, k) => v - f2(two[i])[k])))
  const mean = gaps.reduce((a, b) => a + b) / gaps.length
  assert.ok(mean > 1 && Math.max(...gaps) <= 16 * 0.75, `mean ${mean.toFixed(1)} m, max ${Math.max(...gaps).toFixed(1)} m`)
  assert.ok(maxDisplacement(square(1000), two, LAT) <= 16 * 1.5)
  assert.throws(() => sketch(f, { pass: 0 }), /pass/)
})

// --- fix round 2 ---
test('a hole in a polygon across ±180° is unwrapped next to its outer ring, still unwobbled', () => {
  const outer = [[179.8, LAT], [-179.8, LAT], [-179.8, LAT + 0.2], [179.8, LAT + 0.2], [179.8, LAT]]
  const hole = [[-179.95, LAT + 0.05], [-179.85, LAT + 0.05], [-179.85, LAT + 0.15], [-179.95, LAT + 0.15], [-179.95, LAT + 0.05]]
  const g = sketch({ type: 'Polygon', coordinates: [outer, hole] }, { seed: 1 })
  const xs = g.coordinates[0].map((c) => c[0])
  const [lo, hi] = [Math.min(...xs), Math.max(...xs)]
  for (const [x] of g.coordinates[1]) assert.ok(x >= lo - 1 && x <= hi + 1, `hole lng ${x} vs outer ${lo}..${hi}`)
  assert.deepEqual(g.coordinates[1].map((c) => c[1]), hole.map((c) => c[1]), 'not wobbled')
  for (const [i, [x]] of g.coordinates[1].entries()) assert.ok(Math.abs(Math.abs(x - hole[i][0]) % 360) < 1e-9, 'only shifted by whole turns')
})
