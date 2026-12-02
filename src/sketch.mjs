// sketch(): makes GeoJSON outlines look drawn by hand, with a confident inked
// line rather than noise. Each ring or line is densified to a point every
// `spacing` metres, pushed sideways by a smooth, low-frequency wobble (three
// seeded sines along the arc length, at most `amplitude` metres), then rounded
// with Chaikin's corner cutting.
//
// Pure and deterministic: the input is never mutated, and the wobble is seeded
// from options.seed, else the feature's id, properties.id or properties.title,
// so the same data always draws the same line (no flicker between renders).
//
//   map.addSource('hl', { type: 'geojson', data: sketch(data), promoteId: 'id' })

const M_PER_DEG = 111320
// Wavelengths (metres) and weights of the three sines. The weights sum to 1, so
// the offset never exceeds the amplitude.
const WAVES = [[340, 0.6], [190, 0.28], [110, 0.12]]
// A small ring wobbles at most this share of its shortest bbox side.
const CLAMP = 0.15
// Lines ease the wobble in and out over this many metres, so their ends stay put.
const TAPER_M = 120

const round6 = (n) => Number(n.toFixed(6))

// 32-bit FNV-1a of a string, and a small seeded PRNG (mulberry32).
function hash(str) {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return h >>> 0
}
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const seedOf = (v) => (typeof v === 'number' && Number.isFinite(v) ? hash(`n:${v}`) : hash(`s:${String(v ?? '')}`))

function checkOptions({ amplitude = 10, spacing = 25, smoothing = 2, seed } = {}) {
  if (!(typeof amplitude === 'number' && Number.isFinite(amplitude) && amplitude >= 0))
    throw new TypeError(`blip sketch: amplitude must be a number of metres >= 0, got ${String(amplitude)}`)
  if (!(typeof spacing === 'number' && Number.isFinite(spacing) && spacing > 0))
    throw new TypeError(`blip sketch: spacing must be a number of metres > 0, got ${String(spacing)}`)
  if (!(Number.isInteger(smoothing) && smoothing >= 0 && smoothing <= 6))
    throw new TypeError(`blip sketch: smoothing must be a whole number of rounds from 0 to 6, got ${String(smoothing)}`)
  return { amplitude, spacing, smoothing, seed }
}

// --- one ring or line, in local metres ---

function densify(pts, spacing) {
  const out = [pts[0]]
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i]
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / spacing))
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n])
  }
  return out
}

function chaikin(pts, closed) {
  const out = closed ? [] : [pts[0]]
  const n = pts.length - 1 // segments; a closed ring repeats its first point last
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1]
    const q = [0.75 * ax + 0.25 * bx, 0.75 * ay + 0.25 * by]
    const r = [0.25 * ax + 0.75 * bx, 0.25 * ay + 0.75 * by]
    if (!closed && i === 0) out.push(r)
    else if (!closed && i === n - 1) out.push(q)
    else out.push(q, r)
  }
  out.push(closed ? out[0] : pts[n])
  return out
}

// Offsets each point along its normal by the wobble at its arc length.
function wobble(pts, closed, amplitude, random) {
  const n = pts.length
  const s = [0]
  for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const total = s[n - 1]
  if (!(total > 0) || amplitude === 0) return pts
  // A ring's wobble must meet itself: whole periods around the perimeter, and
  // at least 1, 2 and 3 of them so even a small ring gets a lively outline.
  const waves = WAVES.map(([len, w], k) => {
    const freq = closed ? Math.max(k + 1, Math.round(total / len)) / total : 1 / len
    return { freq, w, phase: random() * 2 * Math.PI }
  })
  const taper = (si) => {
    if (closed) return 1
    const t = Math.min(1, Math.min(si, total - si) / Math.min(TAPER_M, total / 2))
    return t * t * (3 - 2 * t) // smoothstep: 0 at the ends
  }
  const last = closed ? n - 1 : n // a ring's last point is its first
  const out = []
  for (let i = 0; i < last; i++) {
    const prev = closed ? pts[(i - 1 + n - 1) % (n - 1)] : pts[Math.max(0, i - 1)]
    const next = closed ? pts[i + 1] : pts[Math.min(n - 1, i + 1)]
    let tx = next[0] - prev[0], ty = next[1] - prev[1]
    const len = Math.hypot(tx, ty) || 1
    tx /= len; ty /= len
    let w = 0
    for (const { freq, w: weight, phase } of waves) w += weight * Math.sin(2 * Math.PI * freq * s[i] + phase)
    const d = amplitude * w * taper(s[i])
    out.push([pts[i][0] - ty * d, pts[i][1] + tx * d])
  }
  if (closed) out.push(out[0])
  else { out[0] = pts[0]; out[n - 1] = pts[n - 1] }
  return out
}

function sketchPath(coords, closed, opts, random) {
  if (!Array.isArray(coords) || coords.length < 2) return coords
  // Local equirectangular metres around the path's mean latitude: fine at city scale.
  const lat0 = coords.reduce((a, c) => a + c[1], 0) / coords.length
  const kx = M_PER_DEG * Math.cos((lat0 * Math.PI) / 180), ky = M_PER_DEG
  const [x0, y0] = coords[0]
  let pts = coords.map(([x, y]) => [(x - x0) * kx, (y - y0) * ky])
  if (closed && (pts[0][0] !== pts.at(-1)[0] || pts[0][1] !== pts.at(-1)[1])) pts.push(pts[0])
  let amplitude = opts.amplitude
  if (closed) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
    amplitude = Math.min(amplitude, CLAMP * Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)))
  }
  pts = wobble(densify(pts, opts.spacing), closed, amplitude, random)
  for (let i = 0; i < opts.smoothing; i++) pts = chaikin(pts, closed)
  const out = pts.map(([x, y]) => [round6(x0 + x / kx), round6(y0 + y / ky)])
  if (closed) out[out.length - 1] = out[0]
  else { out[0] = coords[0].slice(0, 2); out[out.length - 1] = coords.at(-1).slice(0, 2) }
  return out
}

function sketchGeometry(g, opts, seed) {
  if (!g || typeof g !== 'object') return g
  const random = rng(seed)
  switch (g.type) {
    case 'LineString': return { ...g, coordinates: sketchPath(g.coordinates, false, opts, random) }
    case 'MultiLineString': return { ...g, coordinates: g.coordinates.map((l) => sketchPath(l, false, opts, random)) }
    case 'Polygon': return { ...g, coordinates: g.coordinates.map((r) => sketchPath(r, true, opts, random)) }
    case 'MultiPolygon': return { ...g, coordinates: g.coordinates.map((p) => p.map((r) => sketchPath(r, true, opts, random))) }
    case 'GeometryCollection': return { ...g, geometries: g.geometries.map((x, i) => sketchGeometry(x, opts, hash(`${seed}:${i}`))) }
    default: return structuredClone(g)
  }
}

function sketchFeature(f, opts) {
  const p = f.properties ?? {}
  const key = opts.seed ?? f.id ?? p.id ?? p.title
  return {
    ...f,
    properties: f.properties == null ? f.properties : structuredClone(f.properties),
    geometry: sketchGeometry(f.geometry, opts, seedOf(key)),
  }
}

/**
 * Returns a hand-drawn copy of a Feature, FeatureCollection or Geometry: lines
 * and polygon rings wobble; other geometry passes through. Never mutates the input.
 */
export function sketch(geojson, options = {}) {
  const opts = checkOptions(options)
  if (!geojson || typeof geojson !== 'object') throw new TypeError('blip sketch: expected a GeoJSON Feature, FeatureCollection or Geometry')
  if (geojson.type === 'FeatureCollection') return { ...geojson, features: geojson.features.map((f) => sketchFeature(f, opts)) }
  if (geojson.type === 'Feature') return sketchFeature(geojson, opts)
  return sketchGeometry(geojson, opts, seedOf(opts.seed))
}
