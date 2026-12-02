import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createPlayerMarker, headingFromOrientation, shortestTurn, circlePolygon } from '../src/player-marker.mjs'

const haversine = ([lng1, lat1], [lng2, lat2]) => {
  const rad = Math.PI / 180
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2
  return 2 * 6371008.8 * Math.asin(Math.sqrt(a))
}

// Stubs: no DOM, no browser. Globals are restored after every test.
const saved = ['window', 'navigator', 'document', 'DeviceOrientationEvent'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)])
afterEach(() => {
  for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k] }
})
const setGlobal = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true })

const fakeMap = () => {
  const map = { added: [], layers: [], sources: {}, removed: [], handlers: {}, eased: [], flown: [], zoom: 12 }
  Object.assign(map, {
    addSource: (id, s) => { map.added.push(id); map.sources[id] = { ...s, setData: (d) => { map.sources[id].data = d } } },
    addLayer: (l) => { map.added.push(l.id); map.layers.push(l) },
    getSource: (id) => map.sources[id],
    getLayer: (id) => map.layers.find((l) => l.id === id),
    setLayoutProperty: (id, k, v) => { map.getLayer(id).layout = { ...map.getLayer(id).layout, [k]: v } },
    removeLayer: (id) => { map.removed.push(id); map.layers = map.layers.filter((l) => l.id !== id) },
    removeSource: (id) => { map.removed.push(id); delete map.sources[id] },
    on: (e, f) => { map.handlers[e] = f }, off: (e) => { delete map.handlers[e] },
    easeTo: (o) => map.eased.push(o), flyTo: (o) => map.flown.push(o), getZoom: () => map.zoom,
  })
  return map
}
const fakeMaplibre = () => {
  const made = []
  class Marker {
    constructor(opts) { this.opts = opts; this.rotation = null; this.removed = false; made.push(this) }
    setLngLat(p) { this.lngLat = p; return this }
    addTo() { return this }
    setRotation(d) { this.rotation = d; return this }
    remove() { this.removed = true; return this }
  }
  return { Marker, made }
}
const fakeEl = () => ({ className: '', innerHTML: '', classList: { toggle() {}, add() {}, remove() {} }, style: {}, setAttribute() {} })

test('heading prefers the iOS compass value', () =>
  assert.equal(headingFromOrientation({ webkitCompassHeading: 90, alpha: 10, absolute: true }), 90))
test('heading from absolute alpha is mirrored', () =>
  assert.equal(headingFromOrientation({ alpha: 90, absolute: true }), 270))
test('relative alpha gives no heading', () =>
  assert.equal(headingFromOrientation({ alpha: 90, absolute: false }), null))
test('turning across north takes the short way', () => {
  assert.equal(shortestTurn(359, 1), 2)
  assert.equal(shortestTurn(1, 359), -2)
  assert.equal(shortestTurn(0, 180), 180)
})
test('circlePolygon is closed, has steps+1 points, and the right radius', () => {
  const ring = circlePolygon(100.5, 13.75, 100, 32).coordinates[0]
  assert.equal(ring.length, 33); assert.deepEqual(ring[0], ring[32])
  assert.ok(Math.abs(haversine([100.5, 13.75], ring[8]) - 100) < 1)
})
test('insecure context reports and adds nothing', async () => {
  const map = fakeMap(); const errors = []
  setGlobal('window', { isSecureContext: false })
  const ok = await createPlayerMarker(fakeMaplibre(), map, { onError: (r) => errors.push(r) }).start()
  assert.equal(ok, false); assert.deepEqual(errors, ['insecure']); assert.equal(map.added.length, 0)
})
test('no geolocation reports unavailable', async () => {
  const errors = []
  setGlobal('window', { isSecureContext: true }); setGlobal('navigator', {})
  const ok = await createPlayerMarker(fakeMaplibre(), fakeMap(), { onError: (r) => errors.push(r) }).start()
  assert.equal(ok, false); assert.deepEqual(errors, ['unavailable'])
})
test('permission denied reports and adds nothing', async () => {
  const map = fakeMap(); const errors = []; const ml = fakeMaplibre()
  setGlobal('window', { isSecureContext: true })
  setGlobal('navigator', { geolocation: { watchPosition: (_ok, err) => { err({ code: 1 }); return 1 }, clearWatch() {} } })
  const ok = await createPlayerMarker(ml, map, { onError: (r) => errors.push(r) }).start()
  assert.equal(ok, false); assert.deepEqual(errors, ['denied'])
  assert.equal(map.added.length, 0); assert.equal(ml.made.length, 0)
})
test('a fix adds the marker and accuracy layer; stop removes everything', async () => {
  const map = fakeMap(); const ml = fakeMaplibre(); const updates = []; const cleared = []
  const win = { isSecureContext: true, listeners: {}, addEventListener(e, f) { this.listeners[e] = f }, removeEventListener(e) { delete this.listeners[e] } }
  setGlobal('window', win); setGlobal('document', { createElement: fakeEl })
  setGlobal('navigator', { geolocation: {
    watchPosition: (ok) => { ok({ coords: { longitude: 100.5347, latitude: 13.7455, accuracy: 40, heading: null } }); return 7 },
    clearWatch: (id) => cleared.push(id) } })
  const pm = createPlayerMarker(ml, map, { onUpdate: (p) => updates.push(p) })
  assert.equal(await pm.start(), true)
  assert.equal(ml.made[0].opts.rotationAlignment, 'map')
  assert.deepEqual(map.added, ['blip-player-accuracy', 'blip-player-accuracy-fill'])
  assert.equal(map.layers[0].paint['fill-opacity'], 0.15)
  assert.deepEqual(pm.getPosition(), { lng: 100.5347, lat: 13.7455, accuracy: 40, heading: null })
  assert.equal(updates.length, 1)
  pm.stop()
  assert.deepEqual(cleared, [7]); assert.ok(ml.made[0].removed)
  assert.deepEqual(map.removed.sort(), ['blip-player-accuracy', 'blip-player-accuracy-fill'])
})
test('an accurate fix (< 15 m) hides the accuracy circle', async () => {
  const map = fakeMap()
  setGlobal('window', { isSecureContext: true }); setGlobal('document', { createElement: fakeEl })
  setGlobal('navigator', { geolocation: {
    watchPosition: (ok) => { ok({ coords: { longitude: 1, latitude: 2, accuracy: 5, heading: null } }); return 1 }, clearWatch() {} } })
  await createPlayerMarker(fakeMaplibre(), map).start()
  assert.equal(map.layers[0].layout.visibility, 'none')
})
