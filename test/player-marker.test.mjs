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
const saved = ['window', 'navigator', 'document', 'DeviceOrientationEvent', 'screen'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)])
afterEach(() => {
  for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k] }
})
const setGlobal = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true })

const fakeMap = () => {
  const map = { added: [], layers: [], sources: {}, removed: [], handlers: {}, eased: [], flown: [], zoom: 12 }
  Object.assign(map, {
    addSource: (id, s) => { map.added.push(id); map.sources[id] = { ...s, setData: (d) => { map.sources[id].data = d } } },
    addLayer: (l, before) => {
      map.added.push(l.id)
      const i = before === undefined ? -1 : map.layers.findIndex((x) => x.id === before)
      if (i < 0) map.layers.push(l); else map.layers.splice(i, 0, l)
    },
    getStyle: () => ({ layers: map.layers }),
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

// --- lifecycle: listeners, double start, follow, compass permission ---
const fakeWindow = () => ({ isSecureContext: true, listeners: {}, addEventListener(e, f) { this.listeners[e] = f }, removeEventListener(e) { delete this.listeners[e] } })
const fix = { coords: { longitude: 100.5, latitude: 13.7, accuracy: 40, heading: null } }
const geo = () => {
  const g = { watches: 0, cleared: [], ok: null, watchPosition(ok) { g.watches++; g.ok = ok; ok(fix); return g.watches }, clearWatch(id) { g.cleared.push(id) } }
  return g
}

test('stop() removes every window listener and map handler', async () => {
  const map = fakeMap(); const win = fakeWindow()
  setGlobal('window', win); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: geo() })
  const pm = createPlayerMarker(fakeMaplibre(), map)
  await pm.start()
  assert.ok(Object.keys(win.listeners).length > 0); assert.ok(Object.keys(map.handlers).length > 0)
  pm.stop()
  assert.deepEqual(win.listeners, {}); assert.deepEqual(map.handlers, {})
})
test('start() twice registers one watch', async () => {
  const g = geo(); setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: g })
  const pm = createPlayerMarker(fakeMaplibre(), fakeMap())
  const [a, b] = [pm.start(), pm.start()]
  assert.equal(await a, true); assert.equal(await b, true); assert.equal(g.watches, 1)
})
test('follow eases to fixes, stops on a user drag, and recenter resumes it', async () => {
  const map = fakeMap(); const g = geo()
  setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: g })
  const pm = createPlayerMarker(fakeMaplibre(), map, { follow: true })
  await pm.start()
  assert.equal(map.eased.length, 1)
  map.handlers.dragstart() // the user drags
  g.ok(fix); assert.equal(map.eased.length, 1)
  pm.recenter(); assert.equal(map.flown.length, 1); assert.ok(map.flown[0].zoom >= 15)
  g.ok(fix); assert.equal(map.eased.length, 2)
})
test('follow off never moves the map', async () => {
  const map = fakeMap()
  setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: geo() })
  await createPlayerMarker(fakeMaplibre(), map).start()
  assert.equal(map.eased.length, 0)
})
test('iOS compass permission is requested; a refusal still shows the marker, without heading listeners', async () => {
  const win = fakeWindow(); let asked = 0; const ml = fakeMaplibre()
  setGlobal('window', win); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: geo() })
  setGlobal('DeviceOrientationEvent', { requestPermission: async () => { asked++; return 'denied' } })
  assert.equal(await createPlayerMarker(ml, fakeMap()).start(), true)
  assert.equal(asked, 1); assert.deepEqual(win.listeners, {}); assert.equal(ml.made.length, 1)
})
test('a granted compass permission attaches the orientation listeners', async () => {
  const win = fakeWindow()
  setGlobal('window', win); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: geo() })
  setGlobal('DeviceOrientationEvent', { requestPermission: async () => 'granted' })
  await createPlayerMarker(fakeMaplibre(), fakeMap()).start()
  assert.deepEqual(Object.keys(win.listeners).sort(), ['deviceorientation', 'deviceorientationabsolute'])
})
test('stop() during the compass prompt registers nothing and start() resolves false', async () => {
  const win = fakeWindow(); const map = fakeMap(); const g = geo(); let grant
  setGlobal('window', win); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: g })
  setGlobal('DeviceOrientationEvent', { requestPermission: () => new Promise((r) => { grant = r }) })
  const pm = createPlayerMarker(fakeMaplibre(), map)
  const started = pm.start()
  pm.stop(); grant('granted')
  assert.equal(await started, false)
  assert.deepEqual(win.listeners, {}); assert.deepEqual(map.handlers, {}); assert.equal(g.watches, 0)
})
test('stop() then start() during the prompt leaves a single live run', async () => {
  const win = fakeWindow(); const map = fakeMap(); const g = geo(); const grants = []
  setGlobal('window', win); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: g })
  setGlobal('DeviceOrientationEvent', { requestPermission: () => new Promise((r) => grants.push(r)) })
  const pm = createPlayerMarker(fakeMaplibre(), map)
  const first = pm.start(); pm.stop(); const second = pm.start()
  grants.forEach((r) => r('granted'))
  assert.equal(await first, false); assert.equal(await second, true); assert.equal(g.watches, 1)
})

// --- review fixes: pending start, late denial, screen rotation, layer order ---
test('heading adds the screen rotation', () => {
  assert.equal(headingFromOrientation({ webkitCompassHeading: 10 }, 90), 100)
  assert.equal(headingFromOrientation({ alpha: 90, absolute: true }, 90), 0)
  assert.equal(headingFromOrientation({ webkitCompassHeading: 300 }, 270), 210)
  assert.equal(headingFromOrientation({ webkitCompassHeading: 10 }, -90), 280) // legacy window.orientation
  assert.equal(headingFromOrientation({ alpha: 90, absolute: false }, 90), null)
})
test('the compass heading is corrected for a rotated screen', async () => {
  const win = fakeWindow(); const ml = fakeMaplibre()
  setGlobal('window', win); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: geo() })
  setGlobal('screen', { orientation: { angle: 90 } })
  const pm = createPlayerMarker(ml, fakeMap())
  await pm.start()
  win.listeners.deviceorientation({ webkitCompassHeading: 10 })
  assert.equal(pm.getPosition().heading, 100)
  assert.equal(ml.made[0].rotation, 100)
})
test('stop() before the first fix resolves start() false', async () => {
  const map = fakeMap(); let cleared = 0
  setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl })
  setGlobal('navigator', { geolocation: { watchPosition: () => 3, clearWatch: () => { cleared++ } } }) // never answers
  const pm = createPlayerMarker(fakeMaplibre(), map)
  const started = pm.start()
  await new Promise((r) => setImmediate(r)) // let run() reach watchPosition
  pm.stop()
  const result = await Promise.race([started, new Promise((r) => setTimeout(() => r('pending'), 50))])
  assert.equal(result, false); assert.equal(cleared, 1)
})
test('a denial after the first fix stops and removes the marker', async () => {
  const map = fakeMap(); const ml = fakeMaplibre(); const errors = []; let fail; const cleared = []
  const win = fakeWindow()
  setGlobal('window', win); setGlobal('document', { createElement: fakeEl })
  setGlobal('navigator', { geolocation: { watchPosition: (ok, err) => { fail = err; ok(fix); return 9 }, clearWatch: (id) => cleared.push(id) } })
  const pm = createPlayerMarker(ml, map, { onError: (r) => errors.push(r) })
  assert.equal(await pm.start(), true)
  fail({ code: 1 })
  assert.deepEqual(errors, ['denied']); assert.deepEqual(cleared, [9]); assert.ok(ml.made[0].removed)
  assert.equal(map.getLayer('blip-player-accuracy-fill'), undefined); assert.equal(map.getSource('blip-player-accuracy'), undefined)
  assert.deepEqual(win.listeners, {}); assert.deepEqual(map.handlers, {}); assert.equal(pm.getPosition(), null)
})
test('start() after stop() does not keep the old compass heading', async () => {
  const win = fakeWindow(); const ml = fakeMaplibre()
  setGlobal('window', win); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: geo() })
  const pm = createPlayerMarker(ml, fakeMap())
  await pm.start()
  win.listeners.deviceorientation({ webkitCompassHeading: 40 })
  assert.equal(pm.getPosition().heading, 40)
  pm.stop()
  await pm.start()
  assert.equal(pm.getPosition().heading, null)
})
test('a timeout after the first fix keeps the marker', async () => {
  const ml = fakeMaplibre(); const errors = []; let fail
  setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl })
  setGlobal('navigator', { geolocation: { watchPosition: (ok, err) => { fail = err; ok(fix); return 1 }, clearWatch() {} } })
  const pm = createPlayerMarker(ml, fakeMap(), { onError: (r) => errors.push(r) })
  await pm.start()
  fail({ code: 3 })
  assert.deepEqual(errors, ['unavailable']); assert.ok(!ml.made[0].removed); assert.ok(pm.getPosition())
})
// --- lifecycle: every way a session ends leaves the marker ready to start again ---
test('start() retries after an insecure context', async () => {
  const errors = []; const g = geo()
  setGlobal('window', { isSecureContext: false })
  const pm = createPlayerMarker(fakeMaplibre(), fakeMap(), { onError: (r) => errors.push(r) })
  assert.equal(await pm.start(), false)
  setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: g })
  assert.equal(await pm.start(), true)
  assert.deepEqual(errors, ['insecure']); assert.equal(g.watches, 1); assert.ok(pm.getPosition())
})
test('start() retries after geolocation was missing', async () => {
  setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', {})
  const pm = createPlayerMarker(fakeMaplibre(), fakeMap())
  assert.equal(await pm.start(), false)
  setGlobal('navigator', { geolocation: geo() })
  assert.equal(await pm.start(), true)
})
test('start() retries after an error before the first fix, with one live watch', async () => {
  const cleared = []; let calls = 0; let ok2
  setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl })
  setGlobal('navigator', { geolocation: {
    watchPosition: (ok, err) => { calls++; if (calls === 1) setTimeout(() => err({ code: 2 })); else { ok2 = ok; ok(fix) } return calls },
    clearWatch: (id) => cleared.push(id) } })
  const map = fakeMap(); const win = globalThis.window
  const pm = createPlayerMarker(fakeMaplibre(), map)
  assert.equal(await pm.start(), false)
  assert.deepEqual(cleared, [1]); assert.deepEqual(win.listeners, {}); assert.deepEqual(map.handlers, {})
  assert.equal(await pm.start(), true)
  assert.ok(ok2); assert.deepEqual(cleared, [1])
})
test('start() retries after a denial', async () => {
  let deny = true
  setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl })
  setGlobal('navigator', { geolocation: { watchPosition: (ok, err) => { if (deny) err({ code: 1 }); else ok(fix); return 1 }, clearWatch() {} } })
  const pm = createPlayerMarker(fakeMaplibre(), fakeMap())
  assert.equal(await pm.start(), false)
  deny = false // the user allowed location in the browser settings
  assert.equal(await pm.start(), true)
})
test('a synchronous error clears the watch it came from', async () => {
  const cleared = []
  setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl })
  setGlobal('navigator', { geolocation: { watchPosition: (_ok, err) => { err({ code: 2 }); return 5 }, clearWatch: (id) => cleared.push(id) } })
  assert.equal(await createPlayerMarker(fakeMaplibre(), fakeMap()).start(), false)
  assert.deepEqual(cleared, [5])
})
test('a callback from an ended session is ignored', async () => {
  const ml = fakeMaplibre(); const errors = []; const callbacks = []
  setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl })
  setGlobal('navigator', { geolocation: { watchPosition: (ok, err) => { callbacks.push({ ok, err }); ok(fix); return callbacks.length }, clearWatch() {} } })
  const pm = createPlayerMarker(ml, fakeMap(), { onError: (r) => errors.push(r) })
  await pm.start(); pm.stop()
  callbacks[0].ok(fix); callbacks[0].err({ code: 1 }) // a late answer from the cleared watch
  assert.equal(pm.getPosition(), null); assert.equal(ml.made.length, 1); assert.deepEqual(errors, [])
  await pm.start()
  callbacks[0].err({ code: 1 }) // still stale: must not end the new session
  assert.ok(pm.getPosition()); assert.deepEqual(errors, [])
})
test('stop() during the compass prompt resolves start() false at once', async () => {
  setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: geo() })
  setGlobal('DeviceOrientationEvent', { requestPermission: () => new Promise(() => {}) }) // the prompt never answers
  const pm = createPlayerMarker(fakeMaplibre(), fakeMap())
  const started = pm.start(); pm.stop()
  const result = await Promise.race([started, new Promise((r) => setTimeout(() => r('pending'), 50))])
  assert.equal(result, false)
})
test('start() while active returns the same resolved promise', async () => {
  const g = geo()
  setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: g })
  const pm = createPlayerMarker(fakeMaplibre(), fakeMap())
  assert.equal(await pm.start(), true); assert.equal(await pm.start(), true); assert.equal(g.watches, 1)
})

test('the accuracy layer goes under the labels, also after setStyle', async () => {
  const map = fakeMap()
  map.layers.push({ id: 'water', type: 'fill' }, { id: 'road-label', type: 'symbol' })
  setGlobal('window', fakeWindow()); setGlobal('document', { createElement: fakeEl }); setGlobal('navigator', { geolocation: geo() })
  await createPlayerMarker(fakeMaplibre(), map).start()
  assert.deepEqual(map.layers.map((l) => l.id), ['water', 'blip-player-accuracy-fill', 'road-label'])
  // setStyle: the new style drops our source and layer, then style.load fires.
  map.layers = [{ id: 'land', type: 'background' }, { id: 'place-label', type: 'symbol' }, { id: 'poi', type: 'symbol' }]
  map.sources = {}
  map.handlers['style.load']()
  assert.deepEqual(map.layers.map((l) => l.id), ['land', 'blip-player-accuracy-fill', 'place-label', 'poi'])
})
test('the CSS fallbacks equal the player palette and no rule declares the properties', async () => {
  const { readFileSync } = await import('node:fs')
  const { player } = await import('../src/palettes.mjs')
  const css = readFileSync(new URL('../src/player-marker.css', import.meta.url), 'utf8')
  const want = { fill: player.fill, ink: player.ink, accent: player.accuracy }
  const uses = [...css.matchAll(/var\(--blip-player-(\w+)(?:,\s*([^)]+))?\)/g)]
  assert.ok(uses.length >= 8)
  for (const [m, key, fallback] of uses) assert.equal(fallback?.trim(), want[key], m)
  // Declaring them on .blip-player would shadow overrides set on :root or an ancestor.
  assert.doesNotMatch(css, /--blip-player-\w+\s*:/)
})

test('player-marker.css has a pill locate button at least 44 px tall, and keeps the round one', async () => {
  const { readFileSync } = await import('node:fs')
  const css = readFileSync(new URL('../src/player-marker.css', import.meta.url), 'utf8')
  const pill = css.match(/\.blip-locate--pill\s*\{([^}]*)\}/)
  assert.ok(pill, '.blip-locate--pill rule')
  assert.match(pill[1], /min-height:\s*(4[4-9]|[5-9]\d)px/)
  assert.match(pill[1], /border-radius:\s*999px/)
  assert.match(css, /\.blip-locate\s*\{[^}]*width:\s*48px/)
})
