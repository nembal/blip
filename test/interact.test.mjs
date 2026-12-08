import test, { afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createExpression, latest } from '@maplibre/maplibre-gl-style-spec'
import { enableInteraction, googleMapsLink, linkBuilders, poiIconFor, categoryLabel, featureName, DEFAULT_LAYERS } from '../src/interact.mjs'
import { POI_ICON } from '../src/poi-icons.mjs'
import { createStyle } from '../src/index.mjs'

// --- a tiny fake DOM: enough for the card, and it refuses innerHTML ---
class El {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.listeners = {}
    this.className = ''; this.style = {}; this._text = ''; doc.created.push(this)
  }
  append(...nodes) { for (const n of nodes) { if (typeof n !== 'string') { n.parent?.removeChild(n); n.parent = this } this.children.push(n) } }
  appendChild(n) { this.append(n); return n }
  removeChild(n) { this.children = this.children.filter((c) => c !== n); if (n.parent === this) n.parent = null; return n }
  remove() { this.parent?.removeChild(this) }
  prepend(...nodes) { const rest = this.children; this.children = []; this.append(...nodes); this.children.push(...rest) }
  replaceChildren(...nodes) { for (const c of this.children) if (typeof c !== 'string') c.parent = null; this.children = []; this.append(...nodes) }
  setAttribute(k, v) { this.attrs[k] = String(v) }
  getAttribute(k) { return this.attrs[k] ?? null }
  addEventListener(t, f) { this.listeners[t] = f }
  removeEventListener(t) { delete this.listeners[t] }
  get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') }
  set textContent(v) { this._text = String(v); this.children = [] }
  set innerHTML(_) { throw new Error('innerHTML must not be used') }
  get innerHTML() { throw new Error('innerHTML must not be read') }
  click() { const ev = { stopped: 0, preventDefault() {}, stopPropagation() { ev.stopped++ } }; this.listeners.click?.(ev); return ev }
}
const walk = (el, out = []) => { out.push(el); for (const c of el.children) if (typeof c !== 'string') walk(c, out); return out }
const find = (root, cls) => walk(root).find((e) => e.className.split(' ').includes(cls))
const links = (root) => walk(root).filter((e) => e.tagName === 'A' && e.className.split(' ').includes('blip-card__link'))
const linkNamed = (root, label) => links(root).find((e) => e.textContent === label)

const saved = ['document', 'matchMedia', 'fetch'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)])
afterEach(() => {
  for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k] }
})
const fakeDocument = () => {
  const doc = { created: [], listeners: {} }
  doc.createElement = (tag) => new El(tag, doc)
  doc.addEventListener = (t, f) => { doc.listeners[t] = f }
  doc.removeEventListener = (t, f) => { if (doc.listeners[t] === f) delete doc.listeners[t] }
  doc.body = { tagName: 'BODY' }
  doc.activeElement = doc.body
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true, writable: true })
  return doc
}

const hoverMedia = (matches) => Object.defineProperty(globalThis, 'matchMedia', {
  value: (q) => ({ matches: matches && q === '(hover: hover) and (pointer: fine)' }), configurable: true, writable: true })
const fakeMap = ({ metadata = { 'blip:base': 'https://x.test/blip/' } } = {}) => {
  const map = { handlers: [], styleReads: 0, focused: 0, canvas: { style: { cursor: '' }, focus: () => map.focused++ } }
  map.container = { contains: (n) => Boolean(n && n.inMap) }
  Object.assign(map, {
    getContainer: () => map.container,
    on(type, a, b) { map.handlers.push(b ? { type, layer: a, fn: b } : { type, fn: a }) },
    off(type, a, b) {
      const [layer, fn] = b ? [a, b] : [undefined, a]
      map.handlers = map.handlers.filter((h) => !(h.type === type && h.layer === layer && h.fn === fn))
    },
    getCanvas: () => map.canvas,
    getStyle: () => { map.styleReads++; return { metadata, layers: [] } },
    fire(type, layer, e) { for (const h of map.handlers.filter((h) => h.type === type && h.layer === layer)) h.fn(e) },
  })
  return map
}
const fakeMaplibre = () => {
  const popups = [], markers = []
  class Popup {
    constructor(opts) { this.opts = opts; this.open = false; this.closers = []; popups.push(this) }
    setLngLat(p) { this.lngLat = p; return this }
    setDOMContent(n) { this.content = n; return this }
    setOffset(o) { this.opts = { ...this.opts, offset: o }; return this }
    getElement() { return this.el ??= { contains: (n) => Boolean(n && n.inCard === this) } }
    addTo() { this.open = true; return this }
    on(t, f) { if (t === 'close') this.closers.push(f); return this }
    isOpen() { return this.open }
    remove() { if (this.open) { this.open = false; this.closers.forEach((f) => f()) } return this }
  }
  class Marker {
    constructor(opts) { this.opts = opts; this.removed = false; markers.push(this) }
    setLngLat(p) { this.lngLat = p; return this }
    addTo() { return this }
    getElement() { return this.opts.element }
    remove() { this.removed = true; return this }
  }
  return { Popup, Marker, popups, markers }
}
const openPopups = (ml) => ml.popups.filter((p) => p.open && p.opts.className === 'blip-card')
const tags = (ml) => ml.popups.filter((p) => p.opts.className === 'blip-tag')
const openTag = (ml) => tags(ml).find((p) => p.open)

const siam = {
  properties: { class: 'railway', subclass: 'subway', 'name:en': 'Siam', 'name:latin': 'Sayam' },
  geometry: { type: 'Point', coordinates: [100.534127, 13.745601] },
}
const cafe = {
  properties: { class: 'cafe', subclass: 'cafe', 'name:latin': 'Kope & Co' },
  geometry: { type: 'Point', coordinates: [100.5, 13.7] },
}
const clickEvent = (feature, lngLat = { lng: 1, lat: 2 }) => ({ features: [feature], lngLat, point: { x: 0, y: 0 }, originalEvent: { target: null } })

// --- pure helpers ---
test('googleMapsLink: a name searches by name at the point, rounded to 6 decimals', () => {
  assert.equal(googleMapsLink({ name: 'Siam', lng: 100.53412749, lat: 13.74560149 }),
    'https://www.google.com/maps/search/Siam/@13.745601,100.534127,17z')
})
test('googleMapsLink: without a name it searches the coordinates', () => {
  assert.equal(googleMapsLink({ lng: 100.5347001, lat: 13.7455 }), 'https://www.google.com/maps/search/?api=1&query=13.7455,100.5347')
})
test('googleMapsLink encodes &, spaces and Thai', () => {
  assert.equal(googleMapsLink({ name: 'Kope & Co', lng: 1, lat: 2 }), 'https://www.google.com/maps/search/Kope%20%26%20Co/@2,1,17z')
  assert.equal(googleMapsLink({ name: 'สยาม', lng: 1, lat: 2 }),
    'https://www.google.com/maps/search/%E0%B8%AA%E0%B8%A2%E0%B8%B2%E0%B8%A1/@2,1,17z')
})
test('poiIconFor mirrors the style: subclass wins over class, unmapped gives empty', () => {
  assert.equal(poiIconFor({ class: 'railway', subclass: 'subway' }), 'metro')
  assert.equal(poiIconFor({ class: 'cafe' }), 'coffee')
  assert.equal(poiIconFor({ class: 'shop', subclass: 'clothes' }), '')
  assert.equal(poiIconFor({ class: 'constructor' }), '')
  assert.equal(poiIconFor({}), '')
})
test('categoryLabel humanises subclass or class', () => {
  assert.equal(categoryLabel({ class: 'railway', subclass: 'subway' }), 'Subway')
  assert.equal(categoryLabel({ class: 'cafe' }), 'Cafe')
  assert.equal(categoryLabel({ class: 'place_of_worship' }), 'Place of worship')
  assert.equal(categoryLabel({ kind: 'street' }), 'Street')
  assert.equal(categoryLabel({}), '')
})
test('featureName prefers name:en, then name:latin, then title', () => {
  assert.equal(featureName({ 'name:en': 'A', 'name:latin': 'B', title: 'C' }), 'A')
  assert.equal(featureName({ 'name:latin': 'B', title: 'C' }), 'B')
  assert.equal(featureName({ title: 'C' }), 'C')
  assert.equal(featureName({ name: 'สยาม' }), undefined)
  assert.equal(featureName({ 'name:en': '' }), undefined)
})

// --- hover ---
test('registers mousemove, mouseleave and click on each default layer; the cursor is a pointer only over a named feature', () => {
  fakeDocument(); const map = fakeMap()
  enableInteraction(fakeMaplibre(), map)
  for (const layer of ['poi-transit', 'poi-general'])
    for (const type of ['mousemove', 'mouseleave', 'click'])
      assert.ok(map.handlers.some((h) => h.type === type && h.layer === layer), `${type} on ${layer}`)
  map.fire('mousemove', 'poi-transit', clickEvent(siam))
  assert.equal(map.canvas.style.cursor, 'pointer')
  map.fire('mousemove', 'poi-general', clickEvent(cafe)); map.fire('mouseleave', 'poi-transit', {})
  assert.equal(map.canvas.style.cursor, 'pointer', 'still over a general badge')
  map.fire('mouseleave', 'poi-general', {})
  assert.equal(map.canvas.style.cursor, '')
  map.fire('mousemove', 'poi-general', clickEvent({ properties: { class: 'cafe' }, geometry: { type: 'Point', coordinates: [1, 2] } }))
  assert.equal(map.canvas.style.cursor, '', 'no pointer for a nameless feature')
})
test('DEFAULT_LAYERS is frozen', () => {
  assert.ok(Object.isFrozen(DEFAULT_LAYERS))
  assert.deepEqual([...DEFAULT_LAYERS], ['poi-transit', 'poi-general'])
})
test('the layers option replaces the default layers', () => {
  fakeDocument(); const map = fakeMap()
  enableInteraction(fakeMaplibre(), map, { layers: ['hl-street-core'] })
  assert.deepEqual([...new Set(map.handlers.filter((h) => h.layer).map((h) => h.layer))], ['hl-street-core'])
})

// --- cards ---
test('a click on a named feature opens one card with badge, name, category and the Maps link', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre(); const selected = []
  enableInteraction(ml, map, { onSelect: (i) => selected.push(i) })
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.equal(ml.popups.length, 1)
  const p = ml.popups[0]
  assert.equal(p.opts.className, 'blip-card'); assert.equal(p.opts.maxWidth, '300px')
  assert.equal(p.opts.closeButton, true); assert.equal(p.opts.focusAfterOpen, true)
  assert.deepEqual(p.lngLat, [100.534127, 13.745601])
  assert.match(p.content.textContent, /Siam/); assert.match(p.content.textContent, /Subway/)
  const link = linkNamed(p.content, 'Google Maps')
  assert.equal(link.href, 'https://www.google.com/maps/search/Siam/@13.745601,100.534127,17z')
  assert.equal(link.target, '_blank'); assert.equal(link.rel, 'noopener')
  const img = walk(p.content).find((e) => e.tagName === 'IMG')
  assert.equal(img.src, 'https://x.test/blip/icons/metro.svg'); assert.equal(img.alt, '')
  assert.equal(selected.length, 1); assert.equal(selected[0].name, 'Siam'); assert.equal(selected[0].layer, 'poi-transit')
})
test('a non-point feature anchors the card at the click and shows its title', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, { layers: ['hl-street-core'] })
  const street = { properties: { kind: 'street', title: 'Night market walk' }, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } }
  map.fire('click', 'hl-street-core', clickEvent(street, { lng: 100.5, lat: 13.7 }))
  assert.deepEqual(ml.popups[0].lngLat, [100.5, 13.7])
  assert.match(ml.popups[0].content.textContent, /Night market walk/)
  assert.equal(walk(ml.popups[0].content).find((e) => e.tagName === 'IMG'), undefined, 'no badge for a highlight')
})
test('a feature without any name opens nothing', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre(); const selected = []
  enableInteraction(ml, map, { onSelect: (i) => selected.push(i) })
  map.fire('click', 'poi-general', clickEvent({ properties: { class: 'cafe', name: 'คาเฟ่' }, geometry: { type: 'Point', coordinates: [1, 2] } }))
  assert.equal(ml.popups.length, 0); assert.equal(selected.length, 0)
})
test('only one card is open at a time, and one click on two layers opens one card', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('click', 'poi-transit', clickEvent(siam))
  map.fire('click', 'poi-general', clickEvent(cafe))
  assert.equal(openPopups(ml).length, 1); assert.match(openPopups(ml)[0].content.textContent, /Kope & Co/)
  const shared = clickEvent(siam)
  map.fire('click', 'poi-transit', shared); map.fire('click', 'poi-general', { ...shared, features: [cafe] })
  assert.equal(openPopups(ml).length, 1); assert.match(openPopups(ml)[0].content.textContent, /Siam/)
})
test('a custom linkFor builds the link', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre(); const seen = []
  enableInteraction(ml, map, { linkFor: (info) => { seen.push(info); return `https://maps.example/?q=${info.lat},${info.lng}` } })
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.equal(linkNamed(ml.popups[0].content, 'Google Maps').href, 'https://maps.example/?q=13.745601,100.534127')
  assert.deepEqual(seen[0], { name: 'Siam', lng: 100.534127, lat: 13.745601 })
})
test('a name with markup ends up as text and creates no element', () => {
  const doc = fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  const evil = '<script>alert(1)</script><img src=x onerror=alert(2)>'
  map.fire('click', 'poi-general', clickEvent({ properties: { class: 'cafe', 'name:en': evil }, geometry: { type: 'Point', coordinates: [1, 2] } }))
  const title = find(ml.popups[0].content, 'blip-card__title')
  assert.equal(title.textContent, evil)
  assert.ok(!doc.created.some((e) => e.tagName === 'SCRIPT'))
  assert.equal(doc.created.filter((e) => e.tagName === 'IMG').length, 1, 'only the badge image')
})
test('without iconBase or blip:base metadata the card has no badge image', () => {
  fakeDocument(); const map = fakeMap({ metadata: {} }); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.equal(walk(ml.popups[0].content).find((e) => e.tagName === 'IMG'), undefined)
})
test('an explicit iconBase wins over the style metadata', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, { iconBase: 'https://cdn.test/icons' })
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.equal(walk(ml.popups[0].content).find((e) => e.tagName === 'IMG').src, 'https://cdn.test/icons/metro.svg')
})
test('Escape closes the open card', () => {
  const doc = fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map)
  map.fire('click', 'poi-transit', clickEvent(siam))
  doc.listeners.keydown({ key: 'Enter' }); assert.equal(openPopups(ml).length, 1)
  doc.listeners.keydown({ key: 'Escape' }); assert.equal(openPopups(ml).length, 0)
  map.fire('click', 'poi-transit', clickEvent(siam)); ui.close()
  assert.equal(openPopups(ml).length, 0)
})

// --- pins ---
test('contextmenu drops a pin, prevents the browser menu and calls onPin', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre(); const pins = []; let prevented = 0
  enableInteraction(ml, map, { onPin: (p) => pins.push(p) })
  const handler = map.handlers.find((h) => h.type === 'contextmenu' && !h.layer)
  handler.fn({ lngLat: { lng: 100.5347, lat: 13.7455 }, originalEvent: { preventDefault: () => prevented++, target: null } })
  assert.equal(prevented, 1)
  assert.equal(ml.markers.length, 1)
  assert.equal(ml.markers[0].opts.anchor, 'bottom')
  assert.ok(ml.markers[0].opts.element.className.includes('blip-pin'))
  assert.deepEqual(ml.markers[0].lngLat, [100.5347, 13.7455])
  assert.equal(pins.length, 1); assert.equal(pins[0].lng, 100.5347); assert.equal(pins[0].lat, 13.7455)
})
test('a contextmenu event without an originalEvent still drops a pin', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.handlers.find((h) => h.type === 'contextmenu').fn({ lngLat: { lng: 1, lat: 2 } })
  assert.equal(ml.markers.length, 1)
})
test('clicking a pin opens its card and stops the click reaching the map; Remove pin removes it', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map)
  const pin = ui.dropPin({ lng: 100.5347, lat: 13.7455 })
  assert.equal(openPopups(ml).length, 0, 'a programmatic dropPin opens no card')
  const ev = ml.markers[0].opts.element.click()
  assert.equal(ev.stopped, 1, 'stopPropagation, or the map click would close the card at once')
  const card = openPopups(ml)[0]
  assert.match(card.content.textContent, /Dropped pin/)
  assert.match(card.content.textContent, /13\.745500, 100\.534700/)
  assert.equal(linkNamed(card.content, 'Google Maps').href, 'https://www.google.com/maps/search/?api=1&query=13.7455,100.5347')
  const remove = walk(card.content).find((e) => e.tagName === 'BUTTON' && e.textContent === 'Remove pin')
  remove.click()
  assert.ok(ml.markers[0].removed); assert.equal(openPopups(ml).length, 0)
  pin.remove() // a second remove is harmless
})
test('clearPins removes every pin', () => {
  fakeDocument(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, fakeMap())
  ui.dropPin({ lng: 1, lat: 2 }); ui.dropPin({ lng: 3, lat: 4 })
  ui.clearPins()
  assert.ok(ml.markers.every((m) => m.removed))
})
test('pins: false registers no contextmenu handler', () => {
  fakeDocument(); const map = fakeMap()
  enableInteraction(fakeMaplibre(), map, { pins: false })
  assert.ok(!map.handlers.some((h) => h.type === 'contextmenu'))
  assert.ok(!map.handlers.some((h) => h.type.startsWith('touch')))
})

// --- teardown ---
test('destroy() leaves zero handlers, zero pins, no card and the cursor restored', () => {
  const doc = fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map)
  map.fire('mouseenter', 'poi-transit', {})
  map.fire('click', 'poi-transit', clickEvent(siam))
  ui.dropPin({ lng: 1, lat: 2 }); ui.dropPin({ lng: 3, lat: 4 })
  ui.destroy()
  assert.deepEqual(map.handlers, [])
  assert.deepEqual(doc.listeners, {})
  assert.ok(ml.markers.every((m) => m.removed))
  assert.equal(openPopups(ml).length, 0)
  assert.equal(map.canvas.style.cursor, '')
  ui.destroy() // idempotent
})

// --- files ---
test('interact.mjs has no hex colour literals and no innerHTML', () => {
  const src = readFileSync(new URL('../src/interact.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /#[0-9a-f]{3,8}\b/i)
  assert.doesNotMatch(src, /innerHTML|insertAdjacentHTML|setHTML/)
})
test('interact.css takes every colour from a --blip-card-* property with a fallback, and respects reduced motion', () => {
  const css = readFileSync(new URL('../src/interact.css', import.meta.url), 'utf8')
  const uses = [...css.matchAll(/var\(--blip-card-([\w-]+)(?:,\s*([^)]+))?\)/g)]
  assert.ok(uses.length >= 6)
  for (const [m, , fallback] of uses) assert.ok(fallback?.trim(), `${m} has a fallback`)
  assert.doesNotMatch(css, /--blip-card-[\w-]+\s*:/, 'never declared, so ancestors can override')
  assert.match(css, /prefers-reduced-motion/)
  assert.match(css, /min-height:\s*44px/)
})

// --- fix pass ---
const rightClick = (lngLat, extra = {}) => ({ lngLat, originalEvent: { preventDefault() {}, target: null, ...extra } })
const ctx = (map) => map.handlers.find((h) => h.type === 'contextmenu').fn

test('dropping a pin by right-click opens its card, replacing an open card', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('click', 'poi-transit', clickEvent(siam))
  ctx(map)(rightClick({ lng: 100.5, lat: 13.7 }))
  assert.equal(openPopups(ml).length, 1)
  assert.match(openPopups(ml)[0].content.textContent, /Dropped pin/)
})
test('a contextmenu whose target is a pin or a card drops nothing', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  const target = { closest: (sel) => (sel.includes('.blip-pin') ? {} : null) }
  ctx(map)(rightClick({ lng: 1, lat: 2 }, { target }))
  assert.equal(ml.markers.length, 0)
})
test('a touch long-press (synthetic contextmenu, no target) on a pin drops no second pin', () => {
  const doc = fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  ctx(map)(rightClick({ lng: 1, lat: 2 }, { clientX: 50, clientY: 60 }))
  assert.equal(ml.markers.length, 1)
  const asked = []
  doc.elementFromPoint = (x, y) => { asked.push([x, y]); return { closest: (sel) => (sel.includes('.blip-pin') ? {} : null) } }
  ctx(map)(rightClick({ lng: 1, lat: 2 }, { clientX: 50, clientY: 60 }))
  assert.equal(ml.markers.length, 1); assert.deepEqual(asked, [[50, 60]])
  doc.elementFromPoint = () => ({ closest: () => null }) // the bare map
  ctx(map)(rightClick({ lng: 3, lat: 4 }, { clientX: 300, clientY: 400 }))
  assert.equal(ml.markers.length, 2)
})
test('a pin dropped on a world copy gets wrapped coordinates in its card and link', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre(); const pins = []
  enableInteraction(ml, map, { onPin: (p) => pins.push(p) })
  ctx(map)(rightClick({ lng: 460.5, lat: 13.7, wrap: () => ({ lng: 100.5, lat: 13.7 }) }))
  assert.equal(pins[0].lng, 100.5)
  const card = openPopups(ml)[0]
  assert.match(card.content.textContent, /13\.700000, 100\.500000/)
  assert.equal(linkNamed(card.content, 'Google Maps').href, 'https://www.google.com/maps/search/?api=1&query=13.7,100.5')
  const ui2 = enableInteraction(ml, fakeMap())
  ui2.dropPin({ lng: -259.5, lat: 1 }).remove
  ml.markers.at(-1).opts.element.click()
  assert.match(openPopups(ml).at(-1).content.textContent, /1\.000000, 100\.500000/)
})
test('the style is read at enable and on styledata, not on every click', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  const reads = map.styleReads
  for (let i = 0; i < 3; i++) map.fire('click', 'poi-transit', clickEvent(siam))
  assert.equal(map.styleReads, reads)
  map.fire('styledata', undefined, {})
  assert.equal(map.styleReads, reads + 1)
})
test('Escape is left alone when already handled or typed in a field outside the map', () => {
  const doc = fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('click', 'poi-transit', clickEvent(siam))
  doc.listeners.keydown({ key: 'Escape', defaultPrevented: true })
  assert.equal(openPopups(ml).length, 1)
  doc.activeElement = { matches: (sel) => sel.includes('input') }
  doc.listeners.keydown({ key: 'Escape' })
  assert.equal(openPopups(ml).length, 1, 'a search box elsewhere keeps its Escape')
  doc.activeElement = { inMap: true, matches: (sel) => sel.includes('input') }
  doc.listeners.keydown({ key: 'Escape' })
  assert.equal(openPopups(ml).length, 0, 'an input inside the map does not block it')
})
test('closing a card that held the focus returns it to the map canvas', () => {
  const doc = fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('click', 'poi-transit', clickEvent(siam))
  const popup = openPopups(ml)[0]
  doc.activeElement = { inCard: popup }
  doc.listeners.keydown({ key: 'Escape' })
  assert.equal(map.focused, 1)
  map.fire('click', 'poi-transit', clickEvent(siam))
  doc.activeElement = { matches: () => false } // focus is somewhere else on the page
  doc.listeners.keydown({ key: 'Escape' })
  assert.equal(map.focused, 1, 'focus elsewhere is not stolen')
})
test('dropPin after destroy() is a no-op returning null', () => {
  fakeDocument(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, fakeMap())
  ui.destroy()
  assert.equal(ui.dropPin({ lng: 1, lat: 2 }), null)
  assert.equal(ml.markers.length, 0)
})
test('cards keep clear of the edges by the cardPadding option', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, { cardPadding: { bottom: 120, right: 70 } })
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.deepEqual(ml.popups[0].opts.padding, { bottom: 120, right: 70 })
  assert.equal(ml.popups[0].opts.maxWidth, '300px')
})

// --- hover name tag ---
test('hovering a named feature with a mouse shows its name in a tag above it', () => {
  const doc = fakeDocument(); hoverMedia(true); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('mousemove', 'poi-transit', clickEvent(siam))
  const tag = openTag(ml)
  assert.ok(tag)
  assert.equal(tag.opts.closeButton, false); assert.equal(tag.opts.closeOnClick, false)
  assert.equal(tag.content.textContent, 'Siam')
  assert.deepEqual(tag.lngLat, [100.534127, 13.745601])
  map.fire('mousemove', 'poi-general', clickEvent(cafe)); map.fire('mouseleave', 'poi-transit', {})
  assert.equal(openTag(ml).content.textContent, 'Kope & Co', 'follows the next feature')
  assert.equal(tags(ml).length, 1, 'one tag, reused')
  const evil = '<b>x</b>'
  map.fire('mousemove', 'poi-general', clickEvent({ properties: { 'name:en': evil }, geometry: { type: 'Point', coordinates: [1, 2] } }))
  assert.equal(openTag(ml).content.textContent, evil)
  assert.ok(!doc.created.some((e) => e.tagName === 'B'))
})
test('the tag hides on mouseleave, on click (the card replaces it), on drag and on destroy', () => {
  fakeDocument(); hoverMedia(true); const map = fakeMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map)
  map.fire('mousemove', 'poi-transit', clickEvent(siam))
  map.fire('mouseleave', 'poi-transit', {})
  assert.equal(openTag(ml), undefined, 'mouseleave')
  map.fire('mousemove', 'poi-transit', clickEvent(siam))
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.equal(openTag(ml), undefined, 'click')
  map.fire('mousemove', 'poi-transit', clickEvent(siam))
  assert.equal(openTag(ml), undefined, 'no tag over its own open card')
  map.fire('mouseleave', 'poi-transit', {}); map.fire('mousemove', 'poi-general', clickEvent(cafe))
  assert.ok(openTag(ml), 'another badge still gets its tag')
  map.fire('dragstart', undefined, {})
  assert.equal(openTag(ml), undefined, 'drag')
  map.fire('mousemove', 'poi-general', clickEvent(cafe))
  ui.destroy()
  assert.equal(openTag(ml), undefined, 'destroy')
})
test('no tag on touch (hover media query false) or with hoverNames: false', () => {
  fakeDocument(); hoverMedia(false); let map = fakeMap(); let ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('mousemove', 'poi-transit', clickEvent(siam))
  assert.equal(tags(ml).length, 0)
  hoverMedia(true); map = fakeMap(); ml = fakeMaplibre()
  enableInteraction(ml, map, { hoverNames: false })
  map.fire('mousemove', 'poi-transit', clickEvent(siam))
  assert.equal(tags(ml).length, 0)
  assert.equal(map.canvas.style.cursor, 'pointer', 'the cursor still says it is tappable')
})
test('never a tag for a nameless feature', () => {
  fakeDocument(); hoverMedia(true); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('mousemove', 'poi-general', clickEvent({ properties: { class: 'cafe', name: 'คาเฟ่' }, geometry: { type: 'Point', coordinates: [1, 2] } }))
  assert.equal(openTag(ml), undefined)
})

// --- poiIconFor agrees with the style ---
test("poiIconFor equals the style's icon-image expression for every POI_ICON key", () => {
  const layer = createStyle({ pois: 'all' }).layers.find((l) => l.id === 'poi-general')
  const expr = createExpression(layer.layout['icon-image'], latest.layout_symbol['icon-image'])
  assert.equal(expr.result, 'success', JSON.stringify(expr.value))
  const evalIcon = (properties) => {
    const v = expr.value.evaluate({ zoom: 16 }, { type: 1, properties })
    return typeof v === 'string' ? v : String(v ?? '')
  }
  const cases = []
  for (const key of Object.keys(POI_ICON)) cases.push({ subclass: key }, { class: key }, { class: 'shop', subclass: key })
  cases.push({ class: 'cafe', subclass: 'clothes' }, { class: 'clothes' }, {})
  for (const props of cases) assert.equal(poiIconFor(props), evalIcon(props), JSON.stringify(props))
})

test('a card that would sit over a padded corner pans the map just enough', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre(); const pans = []
  map.panBy = (d) => pans.push(d)
  map.container.getBoundingClientRect = () => ({ left: 0, top: 0, right: 390, bottom: 844 })
  ml.Popup.prototype.getElement = function () { return { contains: () => false, getBoundingClientRect: () => ({ left: 150, top: 540, right: 380, bottom: 720 }) } }
  enableInteraction(ml, map, { cardPadding: { top: 110, right: 76, bottom: 190, left: 12 } })
  map.handlers.find((h) => h.type === 'contextmenu').fn({ lngLat: { lng: 1, lat: 2 }, originalEvent: { preventDefault() {}, target: null } })
  assert.deepEqual(pans, [[66, 66]])
  ml.Popup.prototype.getElement = function () { return { contains: () => false, getBoundingClientRect: () => ({ left: 100, top: 200, right: 300, bottom: 400 }) } }
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.equal(pans.length, 1, 'a card that fits does not move the map')
})

// --- 0.4: neutral "Open in…" links ---
const thai = { properties: { class: 'place_of_worship', 'name:en': 'วัด & Co Bar' }, geometry: { type: 'Point', coordinates: [100.4913, 13.75] } }
test('the card has an "Open in" row: Apple Maps, Google Maps, OpenStreetMap, with exact, encoded hrefs', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('click', 'poi-general', clickEvent(thai))
  const row = find(ml.popups[0].content, 'blip-card__links')
  assert.ok(row); assert.equal(row.getAttribute('role'), 'group'); assert.equal(row.getAttribute('aria-label'), 'Open in')
  const ls = links(ml.popups[0].content)
  assert.deepEqual(ls.map((a) => a.textContent), ['Apple Maps', 'Google Maps', 'OpenStreetMap'])
  const q = encodeURIComponent('วัด & Co Bar')
  assert.equal(q, '%E0%B8%A7%E0%B8%B1%E0%B8%94%20%26%20Co%20Bar')
  assert.deepEqual(ls.map((a) => a.href), [
    `https://maps.apple.com/?ll=13.75,100.4913&q=${q}`,
    `https://www.google.com/maps/search/${q}/@13.75,100.4913,17z`,
    'https://www.openstreetmap.org/?mlat=13.75&mlon=100.4913#map=18/13.75/100.4913',
  ])
  for (const a of ls) { assert.equal(a.target, '_blank'); assert.equal(a.rel, 'noopener') }
})
test('linkBuilders: apple names a nameless point "Dropped pin"; all wrap and round to 6 decimals', () => {
  assert.ok(Object.isFrozen(linkBuilders))
  assert.deepEqual(Object.keys(linkBuilders), ['apple', 'google', 'osm'])
  assert.equal(linkBuilders.apple({ lng: 460.12345678, lat: 13.1 }), 'https://maps.apple.com/?ll=13.1,100.123457&q=Dropped%20pin')
  assert.equal(linkBuilders.osm({ lng: -259.5, lat: 1.0000004 }), 'https://www.openstreetmap.org/?mlat=1&mlon=100.5#map=18/1/100.5')
  assert.equal(linkBuilders.google, googleMapsLink)
})
test("links: ['osm'] shows only OpenStreetMap; a custom object uses its label and href", () => {
  fakeDocument(); let map = fakeMap(); let ml = fakeMaplibre()
  enableInteraction(ml, map, { links: ['osm'] })
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.deepEqual(links(ml.popups[0].content).map((a) => a.textContent), ['OpenStreetMap'])
  map = fakeMap(); ml = fakeMaplibre(); const seen = []
  enableInteraction(ml, map, { links: ['google', { label: 'Grab', href: (i) => { seen.push(i); return `https://grab.example/?to=${i.lat},${i.lng}` } }] })
  map.fire('click', 'poi-transit', clickEvent(siam))
  const ls = links(ml.popups[0].content)
  assert.deepEqual(ls.map((a) => a.textContent), ['Google Maps', 'Grab'])
  assert.equal(ls[1].href, 'https://grab.example/?to=13.745601,100.534127')
  assert.deepEqual(seen[0], { name: 'Siam', lng: 100.534127, lat: 13.745601 })
})
test('links: [] shows no link row, on a badge card or a pin card', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map, { links: [] })
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.equal(find(ml.popups[0].content, 'blip-card__links'), undefined)
  ui.dropPin({ lng: 1, lat: 2 }); ml.markers[0].opts.element.click()
  assert.equal(find(openPopups(ml)[0].content, 'blip-card__links'), undefined)
  assert.ok(walk(openPopups(ml)[0].content).some((e) => e.textContent === 'Remove pin'))
})
test('an unknown link name or a malformed custom link throws at enable time, naming it', () => {
  fakeDocument()
  assert.throws(() => enableInteraction(fakeMaplibre(), fakeMap(), { links: ['apple', 'waze'] }), /waze/)
  assert.throws(() => enableInteraction(fakeMaplibre(), fakeMap(), { links: [{ label: 'X' }] }), /href/)
  assert.throws(() => enableInteraction(fakeMaplibre(), fakeMap(), { links: 'osm' }), /links/)
})
test('the deprecated linkFor still replaces the Google builder only', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, { linkFor: () => 'https://maps.example/' })
  map.fire('click', 'poi-transit', clickEvent(siam))
  const ls = links(ml.popups[0].content)
  assert.deepEqual(ls.map((a) => [a.textContent, a.href]), [
    ['Apple Maps', 'https://maps.apple.com/?ll=13.745601,100.534127&q=Siam'],
    ['Google Maps', 'https://maps.example/'],
    ['OpenStreetMap', 'https://www.openstreetmap.org/?mlat=13.745601&mlon=100.534127#map=18/13.745601/100.534127'],
  ])
})
test('the pin card has the link row above Remove pin, and its Apple link says Dropped pin', () => {
  fakeDocument(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, fakeMap())
  ui.dropPin({ lng: 100.5, lat: 13.7 }); ml.markers[0].opts.element.click()
  const body = openPopups(ml)[0].content
  const kids = body.children.map((c) => c.className)
  assert.ok(kids.indexOf('blip-card__links') >= 0 && kids.indexOf('blip-card__links') < kids.findIndex((k) => k.includes('--secondary')))
  assert.equal(linkNamed(body, 'Apple Maps').href, 'https://maps.apple.com/?ll=13.7,100.5&q=Dropped%20pin')
})

// --- 0.4: card details ---
const flush = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)) }
const ok = (data) => ({ ok: true, status: 200, json: async () => data })
const mockFetch = (route) => {
  const calls = []
  globalThis.fetch = (url, init = {}) => {
    calls.push({ url: String(url), init })
    return new Promise((resolve, reject) => {
      const abort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
      if (init.signal?.aborted) return abort()
      init.signal?.addEventListener('abort', abort)
      Promise.resolve().then(() => route(String(url), init)).then((r) => { if (r !== 'hang') resolve(r) }, reject)
    })
  }
  return calls
}
const watArun = { properties: { class: 'place_of_worship', subclass: 'buddhist', 'name:en': 'Wat Arun' }, geometry: { type: 'Point', coordinates: [100.4889, 13.7437] } }
const osmOnly = (tags) => (url) => (url.includes('overpass') ? ok({ elements: [{ type: 'node', tags: { name: 'Wat Arun', ...tags } }] }) : ok({ query: { geosearch: [] } }))
const commonsA = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Wat_Arun.jpg/330px-Wat_Arun.jpg'
const fullRoute = (url) => {
  if (url.includes('overpass')) return ok({ elements: [{ type: 'way', tags: { 'name:en': 'Wat Arun', opening_hours: 'Mo-Su 08:00-18:00', website: 'https://www.watarun1.com/en', cuisine: 'thai', phone: '+66 2 891 2185', wikipedia: 'en:Wat Arun' } }] })
  if (url.includes('/page/summary/')) return ok({ type: 'standard', extract: 'Wat Arun is a Buddhist temple.', thumbnail: { source: commonsA }, content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Wat_Arun' } } })
  if (url.includes('list=geosearch')) return ok({ query: { geosearch: [] } })
  throw new Error(`unexpected ${url}`)
}
const texts = (root) => walk(root).map((e) => e.textContent)
const quietDebug = () => { const logs = []; const d = console.debug; console.debug = (...a) => logs.push(a); return { logs, restore: () => { console.debug = d } } }

test('details are off by default: no fetch at all', async () => {
  fakeDocument(); const calls = mockFetch(fullRoute); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  assert.equal(calls.length, 0)
  assert.equal(find(ml.popups[0].content, 'blip-card__loading'), undefined)
})
test('details: true shows a loading line, then fills photo, summary, hours, cuisine, phone, website and both credits', async () => {
  fakeDocument(); const calls = mockFetch(fullRoute); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, { details: true })
  map.fire('click', 'poi-general', clickEvent(watArun))
  const body = ml.popups[0].content
  const loading = find(body, 'blip-card__loading')
  assert.equal(loading.textContent, 'Loading details…'); assert.equal(loading.getAttribute('aria-live'), 'polite')
  await flush()
  assert.equal(calls.length, 3, 'Overpass and geosearch in parallel, then the summary named by the wikipedia tag')
  assert.equal(find(body, 'blip-card__loading'), undefined, 'loading line removed')
  const img = find(body, 'blip-card__photo')
  assert.equal(img.tagName, 'IMG'); assert.equal(img.src, commonsA); assert.equal(img.alt, ''); assert.equal(img.loading, 'lazy')
  assert.equal(find(body, 'blip-card__summary').textContent, 'Wat Arun is a Buddhist temple.')
  const t = texts(body)
  for (const s of ['Hours', 'Mo-Su 08:00-18:00', 'Cuisine', 'Thai', 'Phone', 'Website', 'www.watarun1.com']) assert.ok(t.includes(s), s)
  const a = walk(body).filter((e) => e.tagName === 'A')
  assert.equal(a.find((e) => e.textContent === '+66 2 891 2185').href, 'tel:+6628912185')
  const site = a.find((e) => e.textContent === 'www.watarun1.com')
  assert.equal(site.href, 'https://www.watarun1.com/en'); assert.equal(site.target, '_blank'); assert.equal(site.rel, 'noopener')
  const credits = find(body, 'blip-card__credits')
  const ca = walk(credits).filter((e) => e.tagName === 'A')
  assert.deepEqual(ca.map((e) => [e.textContent, e.href]), [
    ['Summary: Wikipedia (CC BY-SA)', 'https://en.wikipedia.org/wiki/Wat_Arun'],
    ['Photo: Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Wat_Arun.jpg'],
    ['Details: © OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'],
  ])
  assert.equal(body.children.at(-1), credits, 'credits at the bottom')
})
test('credits only for the sources shown; a custom function gets only the credits it returns', async () => {
  fakeDocument(); mockFetch(osmOnly({ opening_hours: '24/7' })); let map = fakeMap(); let ml = fakeMaplibre()
  enableInteraction(ml, map, { details: true })
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  let ca = walk(find(ml.popups[0].content, 'blip-card__credits')).filter((e) => e.tagName === 'A').map((e) => e.textContent)
  assert.deepEqual(ca, ['Details: © OpenStreetMap contributors'])
  map = fakeMap(); ml = fakeMaplibre()
  enableInteraction(ml, map, { details: async () => ({ summary: { text: 'Hi.', source: 'Wikipedia', href: 'https://en.wikipedia.org/wiki/X' }, openingHours: '24/7' }) })
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  assert.equal(find(ml.popups[0].content, 'blip-card__credits'), undefined, 'no default credits for the function form')
  map = fakeMap(); ml = fakeMaplibre()
  enableInteraction(ml, map, { details: async () => ({ openingHours: '24/7', credits: [{ label: 'Hours: My API', href: 'https://api.example/' }, { label: 'Bad link', href: 'javascript:alert(1)' }] }) })
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  const cr = find(ml.popups[0].content, 'blip-card__credits')
  assert.deepEqual(walk(cr).filter((e) => e.tagName === 'A').map((e) => [e.textContent, e.href]), [['Hours: My API', 'https://api.example/']])
  assert.ok(texts(cr).includes('Bad link'), 'an unsafe credit link is shown as text')
})
test('a name mismatch finds nothing: loading line removed, card as before, no credits', async () => {
  fakeDocument(); mockFetch((url) => (url.includes('overpass') ? ok({ elements: [{ tags: { name: 'Wat Pho', opening_hours: '24/7' } }] }) : ok({ query: { geosearch: [{ title: 'Wat Pho' }] } })))
  const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, { details: true })
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  const body = ml.popups[0].content
  assert.equal(find(body, 'blip-card__loading'), undefined)
  assert.equal(find(body, 'blip-card__credits'), undefined)
  assert.ok(!texts(body).includes('24/7'))
})
test('closing the card aborts its requests and nothing is written into it afterwards', async () => {
  fakeDocument(); const releases = []
  const release = () => releases.forEach((f) => f())
  const calls = mockFetch((url) => new Promise((r) => { releases.push(() => r(fullRoute(url))) }))
  const map = fakeMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map, { details: true })
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  const body = ml.popups[0].content
  const before = JSON.stringify(texts(body))
  ui.close()
  assert.equal(calls[0].init.signal.aborted, true)
  release(); await flush()
  assert.equal(JSON.stringify(texts(body)), before, 'closed card untouched')
  assert.ok(calls.every((c) => !c.url.includes('/page/summary/')), 'no summary request after the close')
})
test('opening another card aborts the first card\'s requests', async () => {
  fakeDocument(); const calls = mockFetch(() => 'hang'); const map = fakeMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map, { details: true })
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  map.fire('click', 'poi-transit', clickEvent(siam)); await flush()
  assert.equal(calls[0].init.signal.aborted, true)
  assert.equal(calls.filter((c) => c.url.includes('overpass') && !c.init.signal.aborted).length, 1, 'one Overpass request in flight')
  ui.destroy()
})
test('timeoutMs aborts a slow request; the card loses its loading line', async () => {
  fakeDocument(); const dbg = quietDebug()
  try {
    const calls = mockFetch(() => 'hang'); const map = fakeMap(); const ml = fakeMaplibre()
    enableInteraction(ml, map, { details: { timeoutMs: 20 } })
    map.fire('click', 'poi-general', clickEvent(watArun))
    await new Promise((r) => setTimeout(r, 120)); await flush()
    assert.ok(calls.length >= 1 && calls.every((c) => c.init.signal.aborted))
    assert.equal(find(ml.popups[0].content, 'blip-card__loading'), undefined)
    assert.ok(dbg.logs.length <= 1)
  } finally { dbg.restore() }
})
test('results are cached per place, negative ones too: a second open makes no new fetch', async () => {
  fakeDocument(); const calls = mockFetch(fullRoute); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, { details: true })
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  const n = calls.length
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  assert.equal(calls.length, n)
  assert.equal(find(openPopups(ml)[0].content, 'blip-card__summary').textContent, 'Wat Arun is a Buddhist temple.')
  const nothing = { ...cafe, properties: { ...cafe.properties, 'name:latin': 'Nowhere Cafe' } }
  const calls2 = mockFetch((url) => (url.includes('overpass') ? ok({ elements: [] }) : ok({ query: { geosearch: [] } })))
  map.fire('click', 'poi-general', clickEvent(nothing)); await flush()
  const m = calls2.length
  assert.ok(m > 0)
  map.fire('click', 'poi-general', clickEvent(nothing)); await flush()
  assert.equal(calls2.length, m, 'negative cached')
  assert.equal(find(openPopups(ml)[0].content, 'blip-card__loading'), undefined)
})
test('a rejected fetch leaves the card as it was, the loading line swapped for a status line, with at most one console.debug', async () => {
  fakeDocument(); const dbg = quietDebug()
  try {
    mockFetch(() => { throw new TypeError('Failed to fetch') }); const map = fakeMap(); const ml = fakeMaplibre()
    enableInteraction(ml, map, { details: true })
    map.fire('click', 'poi-general', clickEvent(watArun))
    const body = ml.popups[0].content
    const kidsBefore = body.children.filter((c) => !c.className.includes('blip-card__details')).map((c) => c.className)
    await flush()
    assert.equal(find(body, 'blip-card__loading'), undefined)
    assert.deepEqual(body.children.filter((c) => !c.className.includes('blip-card__details')).map((c) => c.className), kidsBefore)
    assert.deepEqual(find(body, 'blip-card__details').children.map((c) => c.className), ['blip-card__status'])
    assert.ok(dbg.logs.length <= 1, `${dbg.logs.length} debug lines`)
  } finally { dbg.restore() }
})
test('custom details function: called with (info, signal); its result goes through the same safe renderer', async () => {
  fakeDocument(); const calls = mockFetch(fullRoute); const map = fakeMap(); const ml = fakeMaplibre(); const seen = []
  enableInteraction(ml, map, { details: async (info, signal) => {
    seen.push([info, signal])
    return { photo: { src: 'https://evil.test/x.jpg', alt: '', credit: 'x', href: 'https://evil.test' }, website: 'javascript:alert(1)', phone: '<b>1</b>', openingHours: '<img src=x onerror=alert(1)>' }
  } })
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  assert.equal(calls.length, 0, 'no built-in requests')
  assert.deepEqual(seen[0][0], { name: 'Wat Arun', lng: 100.4889, lat: 13.7437 })
  assert.ok(seen[0][1] instanceof AbortSignal)
  const body = ml.popups[0].content
  assert.equal(find(body, 'blip-card__photo'), undefined, 'non-wikimedia photo rejected')
  assert.ok(!walk(body).some((e) => e.tagName === 'A' && /^javascript:/i.test(e.href)), 'javascript: website rejected')
  assert.ok(texts(body).includes('<img src=x onerror=alert(1)>'), 'hours as text')
  assert.ok(!walk(body).some((e) => e.tagName === 'B'))
})
test('custom details function errors are handled like network errors', async () => {
  fakeDocument(); const dbg = quietDebug()
  try {
    const map = fakeMap(); const ml = fakeMaplibre()
    enableInteraction(ml, map, { details: async () => { throw new Error('boom') } })
    map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
    assert.equal(find(ml.popups[0].content, 'blip-card__loading'), undefined)
    assert.ok(dbg.logs.length <= 1)
  } finally { dbg.restore() }
})
test('the pin card gets the link row but never fetches details', async () => {
  fakeDocument(); const calls = mockFetch(fullRoute); const ml = fakeMaplibre(); const map = fakeMap()
  const ui = enableInteraction(ml, map, { details: true })
  ctx(map)(rightClick({ lng: 100.5, lat: 13.7 })); await flush()
  ui.dropPin({ lng: 1, lat: 2 }); ml.markers[1].opts.element.click(); await flush()
  assert.equal(calls.length, 0)
  assert.ok(find(openPopups(ml)[0].content, 'blip-card__links'))
  assert.equal(find(openPopups(ml)[0].content, 'blip-card__loading'), undefined)
})
test('an invalid details option throws at enable time', () => {
  fakeDocument()
  assert.throws(() => enableInteraction(fakeMaplibre(), fakeMap(), { details: 'yes' }), /details/)
})
test('destroy() aborts an in-flight details request', async () => {
  fakeDocument(); const calls = mockFetch(() => 'hang'); const map = fakeMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map, { details: true })
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  ui.destroy()
  assert.ok(calls[0].init.signal.aborted)
})

// --- 0.4 fix pass ---
test('Wikipedia shows in the card while Overpass is still out; the OSM rows join it later, link row untouched', async () => {
  fakeDocument(); let releaseOsm
  mockFetch((url) => {
    if (url.includes('overpass')) return new Promise((r) => { releaseOsm = () => r(ok({ elements: [{ tags: { name: 'Wat Arun', opening_hours: '24/7' } }] })) })
    if (url.includes('list=geosearch')) return ok({ query: { geosearch: [{ title: 'Wat Arun' }] } })
    return fullRoute(url)
  })
  const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, { details: true })
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  const body = ml.popups[0].content
  const linksRow = find(body, 'blip-card__links')
  assert.equal(find(body, 'blip-card__summary').textContent, 'Wat Arun is a Buddhist temple.')
  assert.ok(find(body, 'blip-card__loading'), 'still loading the rest')
  assert.ok(!texts(body).includes('24/7'))
  releaseOsm(); await flush()
  assert.ok(texts(body).includes('24/7'))
  assert.equal(find(body, 'blip-card__loading'), undefined)
  assert.equal(find(body, 'blip-card__links'), linksRow, 'the same link row element')
  assert.equal(walk(body).filter((e) => e.className === 'blip-card__photo').length, 1, 'one photo')
  assert.equal(walk(body).filter((e) => e.className === 'blip-card__credits').length, 1, 'one credits line')
  assert.equal(body.children.at(-1).className, 'blip-card__credits')
})
test('Wikipedia is rendered within the deadline even when Overpass never answers', async () => {
  fakeDocument(); const dbg = quietDebug()
  try {
    mockFetch((url) => (url.includes('overpass') ? 'hang' : url.includes('list=geosearch') ? ok({ query: { geosearch: [{ title: 'Wat Arun' }] } }) : fullRoute(url)))
    const map = fakeMap(); const ml = fakeMaplibre()
    enableInteraction(ml, map, { details: { timeoutMs: 80 } })
    map.fire('click', 'poi-general', clickEvent(watArun))
    await new Promise((r) => setTimeout(r, 150)); await flush()
    const body = ml.popups[0].content
    assert.ok(find(body, 'blip-card__summary')); assert.equal(find(body, 'blip-card__loading'), undefined)
  } finally { dbg.restore() }
})
test('an Overpass 502 is not cached; Overpass backs off 60 s, then 120 s, and resets on success', async (t) => {
  fakeDocument(); const dbg = quietDebug()
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  try {
    let osmStatus = 502
    const calls = mockFetch((url) => (url.includes('overpass')
      ? (osmStatus === 200 ? ok({ elements: [] }) : { ok: false, status: osmStatus, json: async () => ({}) })
      : ok({ query: { geosearch: [] } })))
    const map = fakeMap(); const ml = fakeMaplibre()
    enableInteraction(ml, map, { details: true })
    const tap = async () => { const n = calls.length; map.fire('click', 'poi-general', clickEvent(watArun)); await flush(); return calls.slice(n).map((c) => (c.url.includes('overpass') ? 'osm' : 'wiki')) }
    assert.deepEqual(await tap(), ['osm', 'wiki'], 'first tap: both')
    assert.deepEqual(await tap(), ['wiki'], 'not cached, and Overpass skipped in its backoff')
    t.mock.timers.tick(59_000)
    assert.deepEqual(await tap(), ['wiki'], 'still in the 60 s window')
    t.mock.timers.tick(2_000)
    assert.deepEqual(await tap(), ['osm', 'wiki'], 'fetched again after the window')
    t.mock.timers.tick(61_000)
    assert.deepEqual(await tap(), ['wiki'], 'second failure doubled the window to 120 s')
    t.mock.timers.tick(60_000)
    osmStatus = 200
    assert.deepEqual(await tap(), ['osm', 'wiki'], 'after 120 s')
    assert.deepEqual(await tap(), [], 'success: cached')
  } finally { dbg.restore() }
})
test('an Overpass timeout or runtime-error remark backs off too; a card abort does not', async (t) => {
  fakeDocument(); const dbg = quietDebug()
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  try {
    const calls = mockFetch((url) => (url.includes('overpass') ? ok({ remark: 'runtime error: out of memory', elements: [] }) : ok({ query: { geosearch: [] } })))
    const map = fakeMap(); const ml = fakeMaplibre()
    const ui = enableInteraction(ml, map, { details: true })
    map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
    map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
    assert.equal(calls.filter((c) => c.url.includes('overpass')).length, 1, 'remark error: backoff, and not cached as "nothing found"')
    assert.equal(calls.filter((c) => c.url.includes('geosearch')).length, 2)
    const fresh = fakeMap(); const ml2 = fakeMaplibre()
    const calls2 = mockFetch(() => 'hang')
    const ui2 = enableInteraction(ml2, fresh, { details: true })
    fresh.fire('click', 'poi-general', clickEvent(watArun)); await flush()
    ui2.close()
    fresh.fire('click', 'poi-general', clickEvent(watArun)); await flush()
    assert.equal(calls2.filter((c) => c.url.includes('overpass')).length, 2, 'closing the card is not an Overpass failure')
    ui.destroy(); ui2.destroy()
  } finally { dbg.restore() }
})
test('a custom fetcher that ignores the abort signal never writes into a closed or replaced card', async () => {
  fakeDocument(); const pending = []
  const map = fakeMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map, { details: () => new Promise((r) => pending.push(r)) })
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  const first = ml.popups[0].content
  const before1 = JSON.stringify(texts(first))
  map.fire('click', 'poi-transit', clickEvent(siam)); await flush()
  const second = openPopups(ml)[0].content
  pending[0]({ openingHours: 'LATE 1' }); await flush()
  assert.equal(JSON.stringify(texts(first)), before1, 'replaced card untouched')
  assert.ok(!texts(second).includes('LATE 1'), 'and nothing leaks into the new card')
  const before2 = JSON.stringify(texts(second))
  ui.close()
  pending[1]({ openingHours: 'LATE 2' }); await flush()
  assert.equal(JSON.stringify(texts(second)), before2, 'closed card untouched')
})
test('details options are checked at enable time; undefined keys fall back to defaults', async () => {
  fakeDocument()
  for (const bad of [{ timeoutMs: 0 }, { timeoutMs: -5 }, { timeoutMs: Infinity }, { timeoutMs: '6000' }, { overpassUrl: 'javascript:alert(1)' }, { overpassUrl: 'ftp://x.test/' }])
    assert.throws(() => enableInteraction(fakeMaplibre(), fakeMap(), { details: bad }), /timeoutMs|overpassUrl/, JSON.stringify(bad))
  const calls = mockFetch((url) => (url.includes('overpass') ? ok({ elements: [] }) : ok({ query: { geosearch: [] } })))
  const map = fakeMap()
  enableInteraction(fakeMaplibre(), map, { details: { overpassUrl: undefined, timeoutMs: undefined } })
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  assert.ok(calls.some((c) => c.url === 'https://overpass-api.de/api/interpreter'))
})
test('linkFor without google in links warns once', () => {
  fakeDocument(); const warns = []; const w = console.warn; console.warn = (...a) => warns.push(a.join(' '))
  try {
    enableInteraction(fakeMaplibre(), fakeMap(), { linkFor: () => 'https://x.test/', links: ['osm'] })
    enableInteraction(fakeMaplibre(), fakeMap(), { linkFor: () => 'https://x.test/', links: ['apple'] })
    enableInteraction(fakeMaplibre(), fakeMap(), { linkFor: () => 'https://x.test/' })
    assert.equal(warns.length, 1); assert.match(warns[0], /linkFor/)
  } finally { console.warn = w }
})
test('a custom link with an unsafe href, or a builder that throws, is left out; the rest of the card stays', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, { links: [
    'osm',
    { label: 'Evil', href: () => 'javascript:alert(1)' },
    { label: 'Broken', href: () => { throw new Error('nope') } },
    { label: 'Fine', href: () => 'https://fine.example/' },
  ] })
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.deepEqual(links(ml.popups[0].content).map((a) => a.textContent), ['OpenStreetMap', 'Fine'])
  assert.match(ml.popups[0].content.textContent, /Siam/)
})
test('after its pan the card is checked once more (the popup may flip its anchor while the map moves)', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre(); const pans = []; const onces = []
  map.panBy = (d) => pans.push(d)
  map.once = (type, fn) => onces.push([type, fn])
  map.container.getBoundingClientRect = () => ({ left: 0, top: 0, right: 390, bottom: 844 })
  let rect = { left: 20, top: 40, right: 280, bottom: 400 }
  ml.Popup.prototype.getElement = function () { return { contains: () => false, getBoundingClientRect: () => rect } }
  enableInteraction(ml, map, { cardPadding: { top: 100, right: 12, bottom: 190, left: 12 } })
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.deepEqual(pans, [[0, -60]])
  assert.equal(onces.length, 1); assert.equal(onces[0][0], 'moveend')
  rect = { left: 20, top: 560, right: 280, bottom: 900 } // flipped below its point during the pan
  onces[0][1]()
  assert.deepEqual(pans[1], [0, 246])
  assert.equal(onces.length, 1, 'only one re-check, so it cannot loop')
})

// --- hover and selected feature-state on GeoJSON highlights ---
// The fake map gains sources, layers and a feature-state log.
const stateMap = (opts) => {
  const map = fakeMap(opts)
  map.sources = { hl: { type: 'geojson' }, openmaptiles: { type: 'vector' } }
  map.layerSources = { 'hl-area-fill': 'hl', 'hl-street-core': 'hl', 'poi-transit': 'openmaptiles', 'poi-general': 'openmaptiles' }
  map.states = []
  map.errors = [] // MapLibre does not throw for a missing source: it fires an ErrorEvent, which is logged
  map.store = {} // source -> id -> state, dropped with the source
  map.getSource = (id) => map.sources[id]
  map.getLayer = (id) => (map.layerSources[id] ? { id, source: map.layerSources[id] } : undefined)
  map.setFeatureState = (target, state) => {
    if (!map.sources[target.source]) { map.errors.push(`setFeatureState: no source ${target.source}`); return }
    map.states.push([target.source, target.id, state])
    const src = (map.store[target.source] ??= {})
    src[target.id] = { ...src[target.id], ...state }
  }
  map.getFeatureState = (target) => {
    if (!map.sources[target.source]) { map.errors.push(`getFeatureState: no source ${target.source}`); return undefined }
    return { ...map.store[target.source]?.[target.id] }
  }
  map.removeSource = (id) => { delete map.sources[id]; delete map.store[id] }
  map.addSource = (id, src) => { map.sources[id] = src }
  return map
}
const hlLayers = { layers: ['poi-transit', 'poi-general', 'hl-street-core', 'hl-area-fill'] }
const hlArea = (id, title, extra = {}) => ({ id, source: 'hl', properties: { kind: 'area', color: 'gold', title, ...extra },
  geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } })
const watPho = hlArea('wat-pho', 'Wat Pho', { note: 'The reclining Buddha. Go early.', icon: 'stupa' })
const chinatown = hlArea('chinatown', 'Chinatown')

test('hovering a highlight with an id sets hover; moving to another clears the first; mouseleave clears', () => {
  fakeDocument(); hoverMedia(true); const map = stateMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, hlLayers)
  map.fire('mousemove', 'hl-area-fill', clickEvent(watPho))
  assert.deepEqual(map.states, [['hl', 'wat-pho', { hover: true }]])
  map.fire('mousemove', 'hl-area-fill', clickEvent(watPho))
  assert.equal(map.states.length, 1, 'no repeat while over the same feature')
  map.fire('mousemove', 'hl-area-fill', clickEvent(chinatown))
  assert.deepEqual(map.states.slice(1), [['hl', 'wat-pho', { hover: false }], ['hl', 'chinatown', { hover: true }]])
  map.fire('mouseleave', 'hl-area-fill', {})
  assert.deepEqual(map.states.at(-1), ['hl', 'chinatown', { hover: false }])
})

test('a highlight shows its title in the hover tag', () => {
  fakeDocument(); hoverMedia(true); const map = stateMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, hlLayers)
  map.fire('mousemove', 'hl-area-fill', clickEvent(watPho, { lng: 100.49, lat: 13.74 }))
  assert.equal(openTag(ml).content.textContent, 'Wat Pho')
  assert.deepEqual(openTag(ml).lngLat, [100.49, 13.74])
})

test('a click opens the card and selects the feature; closing the card clears it; another card moves it', () => {
  fakeDocument(); const map = stateMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map, hlLayers)
  map.fire('click', 'hl-area-fill', clickEvent(watPho))
  assert.deepEqual(map.states, [['hl', 'wat-pho', { selected: true }]])
  ui.close()
  assert.deepEqual(map.states.at(-1), ['hl', 'wat-pho', { selected: false }])
  map.fire('click', 'hl-area-fill', clickEvent(watPho))
  map.fire('click', 'hl-area-fill', clickEvent(chinatown))
  assert.deepEqual(map.states.slice(-2), [['hl', 'wat-pho', { selected: false }], ['hl', 'chinatown', { selected: true }]])
  openPopups(ml)[0].remove() // the close button
  assert.deepEqual(map.states.at(-1), ['hl', 'chinatown', { selected: false }])
  map.fire('click', 'hl-area-fill', clickEvent(watPho))
  map.fire('contextmenu', undefined, { lngLat: { lng: 1, lat: 2 }, originalEvent: { preventDefault() {} } })
  assert.deepEqual(map.states.at(-1), ['hl', 'wat-pho', { selected: false }], 'a pin card replaces it')
})

test('destroy() clears every hover and selected state it set', () => {
  fakeDocument(); hoverMedia(true); const map = stateMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map, hlLayers)
  map.fire('click', 'hl-area-fill', clickEvent(watPho))
  map.fire('mousemove', 'hl-area-fill', clickEvent(chinatown))
  map.states.length = 0
  ui.destroy()
  assert.deepEqual(map.states.sort(), [['hl', 'chinatown', { hover: false }], ['hl', 'wat-pho', { selected: false }]])
})

test('features without an id, and vector-tile POIs, never get feature-state', () => {
  fakeDocument(); hoverMedia(true); const map = stateMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map, hlLayers)
  const noId = { ...chinatown, id: undefined }
  map.fire('mousemove', 'hl-area-fill', clickEvent(noId))
  map.fire('click', 'hl-area-fill', clickEvent(noId))
  const poi = { ...siam, id: 1234, source: 'openmaptiles', sourceLayer: 'poi' }
  map.fire('mousemove', 'poi-transit', clickEvent(poi))
  map.fire('click', 'poi-transit', clickEvent(poi))
  ui.destroy()
  assert.deepEqual(map.states, [])
  assert.equal(openPopups(ml).length, 0, 'destroyed')
})

test('a source gone after a style switch, or a map without feature-state, is skipped quietly', () => {
  fakeDocument(); hoverMedia(true); const map = stateMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map, hlLayers)
  map.fire('mousemove', 'hl-area-fill', clickEvent(watPho))
  map.removeSource('hl') // setStyle dropped it
  assert.doesNotThrow(() => map.fire('mousemove', 'hl-area-fill', clickEvent(chinatown)))
  assert.doesNotThrow(() => map.fire('click', 'hl-area-fill', clickEvent(chinatown)))
  assert.doesNotThrow(() => ui.destroy())
  assert.deepEqual(map.errors, [])
  const bare = fakeMap() // no getSource / setFeatureState at all
  const ui2 = enableInteraction(fakeMaplibre(), bare, hlLayers)
  assert.doesNotThrow(() => { bare.fire('mousemove', 'hl-area-fill', clickEvent(watPho)); bare.fire('click', 'hl-area-fill', clickEvent(watPho)); ui2.destroy() })
})

test("a highlight card shows its note as text and its icon property as the badge", () => {
  const doc = fakeDocument(); const map = stateMap(); const ml = fakeMaplibre(); const selected = []
  enableInteraction(ml, map, { ...hlLayers, onSelect: (i) => selected.push(i) })
  map.fire('click', 'hl-area-fill', clickEvent(watPho))
  const content = openPopups(ml)[0].content
  assert.equal(find(content, 'blip-card__title').textContent, 'Wat Pho')
  assert.equal(find(content, 'blip-card__note').tagName, 'P')
  assert.equal(find(content, 'blip-card__note').textContent, 'The reclining Buddha. Go early.')
  assert.equal(walk(content).find((e) => e.tagName === 'IMG').src, 'https://x.test/blip/icons/stupa.svg')
  assert.equal(selected[0].icon, 'stupa')
  const evil = hlArea('x', 'X', { note: '<img src=x onerror=alert(1)>', icon: '../evil' })
  map.fire('click', 'hl-area-fill', clickEvent(evil))
  const c2 = openPopups(ml)[0].content
  assert.equal(find(c2, 'blip-card__note').textContent, '<img src=x onerror=alert(1)>')
  assert.equal(walk(c2).find((e) => e.tagName === 'IMG'), undefined, 'an icon name outside [a-z0-9-] is ignored')
  assert.ok(!doc.created.some((e) => e.tagName === 'IMG' && e.src?.includes('evil')))
  map.fire('click', 'hl-area-fill', clickEvent(chinatown))
  assert.equal(find(openPopups(ml)[0].content, 'blip-card__note'), undefined, 'no note, no paragraph')
})

test('after a style reload the same feature lights up again (the old states died with the source)', () => {
  fakeDocument(); hoverMedia(true); const map = stateMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, hlLayers)
  map.fire('mousemove', 'hl-area-fill', clickEvent(watPho))
  map.fire('style.load', undefined, {})
  map.states.length = 0
  map.fire('mousemove', 'hl-area-fill', clickEvent(watPho))
  assert.deepEqual(map.states, [['hl', 'wat-pho', { hover: true }]])
})

// --- fix round 1 ---
test('removing the source while hovered and selected, then moving, closing or destroying, fires no error event', () => {
  for (const end of ['mousemove', 'close', 'destroy', 'leave']) {
    fakeDocument(); hoverMedia(true); const map = stateMap(); const ml = fakeMaplibre()
    const ui = enableInteraction(ml, map, hlLayers)
    map.fire('click', 'hl-area-fill', clickEvent(watPho))
    map.fire('mousemove', 'hl-area-fill', clickEvent(watPho))
    map.removeSource('hl')
    if (end === 'mousemove') map.fire('mousemove', 'hl-area-fill', clickEvent(chinatown))
    if (end === 'close') ui.close()
    if (end === 'destroy') ui.destroy()
    if (end === 'leave') map.fire('mouseleave', 'hl-area-fill', {})
    assert.deepEqual(map.errors, [], end)
  }
})

test('after removeSource/addSource (or a diffed setStyle) the same feature lights up again', () => {
  fakeDocument(); hoverMedia(true); const map = stateMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, hlLayers)
  map.fire('click', 'hl-area-fill', clickEvent(watPho))
  map.fire('mousemove', 'hl-area-fill', clickEvent(watPho))
  map.removeSource('hl'); map.addSource('hl', { type: 'geojson' }) // no style.load
  map.fire('mousemove', 'hl-area-fill', clickEvent(watPho))
  assert.deepEqual(map.getFeatureState({ source: 'hl', id: 'wat-pho' }), { hover: true })
  assert.deepEqual(map.errors, [])
})

test('style.load forgets what was under the mouse', () => {
  fakeDocument(); hoverMedia(true); const map = stateMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, hlLayers)
  map.fire('mousemove', 'hl-area-fill', clickEvent(watPho))
  map.fire('style.load', undefined, {})
  assert.equal(map.canvas.style.cursor, '', 'no stale pointer')
  assert.equal(openTag(ml), undefined, 'no stale tag')
})

test('an untitled highlight with an id still glows on hover, with no tag, pointer or card', () => {
  fakeDocument(); hoverMedia(true); const map = stateMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map, hlLayers)
  const plain = { ...hlArea('plain', ''), properties: { kind: 'area', color: 'mint' } }
  map.fire('mousemove', 'hl-area-fill', clickEvent(plain))
  assert.deepEqual(map.states, [['hl', 'plain', { hover: true }]])
  assert.equal(openTag(ml), undefined)
  assert.equal(map.canvas.style.cursor, '')
  map.fire('click', 'hl-area-fill', clickEvent(plain))
  assert.equal(openPopups(ml).length, 0)
  map.fire('mouseleave', 'hl-area-fill', {})
  assert.deepEqual(map.states.at(-1), ['hl', 'plain', { hover: false }])
  ui.destroy()
})

// --- 6.0.3: cards that follow the map, the night theme, a visible details outcome ---
// A map that can project points and has a zoom, a size and layers with zoom ranges.
const viewMap = ({ zoom = 16, layers = { 'poi-general': { minzoom: 15.5 }, 'poi-transit': { minzoom: 13 } }, theme } = {}) => {
  const map = fakeMap({ metadata: { 'blip:base': 'https://x.test/blip/', ...(theme ? { 'blip:theme': theme } : {}) } })
  map.zoom = zoom; map.offset = { x: 0, y: 0 }
  map.container = { ...map.container, clientWidth: 400, clientHeight: 800 }
  map.layerDefs = layers
  map.getZoom = () => map.zoom
  map.getLayer = (id) => (map.layerDefs[id] ? { id, ...map.layerDefs[id] } : undefined)
  map.getLayoutProperty = (id, key) => map.layerDefs[id]?.layout?.[key]
  // Every point sits mid-map, shifted by offset: enough to move it off screen.
  map.project = () => ({ x: 200 + map.offset.x, y: 400 + map.offset.y })
  return map
}
const blipCafe = { properties: { class: 'cafe', 'name:en': 'Kope' }, geometry: { type: 'Point', coordinates: [100.5, 13.7] } }

test('the card closes when its place leaves the screen after a move', () => {
  fakeDocument(); const map = viewMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('click', 'poi-general', clickEvent(blipCafe))
  map.offset = { x: 150, y: 0 }; map.fire('moveend', undefined, {})
  assert.equal(openPopups(ml).length, 1, 'still on screen: stays open')
  map.offset = { x: 260, y: 0 }; map.fire('moveend', undefined, {})
  assert.equal(openPopups(ml).length, 0, 'off screen: closed')
})
test('the card closes when the map zooms out past where its badge layer is drawn', () => {
  fakeDocument(); const map = viewMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('click', 'poi-general', clickEvent(blipCafe))
  map.zoom = 15.6; map.fire('moveend', undefined, {})
  assert.equal(openPopups(ml).length, 1)
  map.zoom = 14; map.fire('moveend', undefined, {})
  assert.equal(openPopups(ml).length, 0, 'the badge is gone below minzoom 15.5, so is its card')
})
test('the card closes when its layer is hidden or removed by a style change', () => {
  for (const change of ['hide', 'remove']) {
    fakeDocument(); const map = viewMap(); const ml = fakeMaplibre()
    enableInteraction(ml, map)
    map.fire('click', 'poi-general', clickEvent(blipCafe))
    if (change === 'hide') map.layerDefs['poi-general'].layout = { visibility: 'none' }
    else delete map.layerDefs['poi-general']
    map.fire('styledata', undefined, {})
    assert.equal(openPopups(ml).length, 0, change)
  }
})
test('a pin card stays open at any zoom while the pin is on screen', () => {
  fakeDocument(); const map = viewMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('contextmenu', undefined, { lngLat: { lng: 1, lat: 2 }, originalEvent: { preventDefault() {} } })
  map.zoom = 2; map.fire('moveend', undefined, {})
  assert.equal(openPopups(ml).length, 1)
  map.offset = { x: 0, y: -500 }; map.fire('moveend', undefined, {})
  assert.equal(openPopups(ml).length, 0)
})
test('autoClose: false keeps the card open wherever the map goes; a map without project() is left alone', () => {
  fakeDocument(); let map = viewMap(); let ml = fakeMaplibre()
  enableInteraction(ml, map, { autoClose: false })
  map.fire('click', 'poi-general', clickEvent(blipCafe))
  map.zoom = 3; map.offset = { x: 900, y: 0 }; map.fire('moveend', undefined, {}); map.fire('styledata', undefined, {})
  assert.equal(openPopups(ml).length, 1)
  map = fakeMap(); ml = fakeMaplibre() // no project, getZoom or getLayer
  enableInteraction(ml, map)
  map.fire('click', 'poi-general', clickEvent(blipCafe)); map.fire('moveend', undefined, {})
  assert.equal(openPopups(ml).length, 1)
})
test('cards are 300 px wide at most, so a long place name has room', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.equal(ml.popups[0].opts.maxWidth, '300px')
})
test('on a night style the card and the tag get the blip-card--night class; switching the style updates an open card', () => {
  fakeDocument(); hoverMedia(true); const map = viewMap({ theme: 'night' }); const ml = fakeMaplibre()
  ml.Popup.prototype.addClassName = function (c) { (this.log ??= []).push(['+', c]); return this }
  ml.Popup.prototype.removeClassName = function (c) { (this.log ??= []).push(['-', c]); return this }
  enableInteraction(ml, map)
  map.fire('mousemove', 'poi-transit', clickEvent(siam))
  const tag = ml.popups.find((p) => p.open && p.opts.className.startsWith('blip-tag'))
  assert.equal(tag.opts.className, 'blip-tag blip-card--night')
  map.fire('click', 'poi-transit', clickEvent(siam))
  const card = ml.popups.find((p) => p.open && p.opts.className.startsWith('blip-card'))
  assert.equal(card.opts.className, 'blip-card blip-card--night')
  map.getStyle = () => ({ metadata: { 'blip:theme': 'day' }, layers: [] })
  map.fire('styledata', undefined, {})
  map.fire('styledata', undefined, {}) // no change, no churn
  assert.deepEqual(card.log, [['-', 'blip-card--night']])
  map.getStyle = () => ({ metadata: { 'blip:theme': 'night' }, layers: [] })
  map.fire('styledata', undefined, {})
  assert.deepEqual(card.log, [['-', 'blip-card--night'], ['+', 'blip-card--night']])
  assert.deepEqual(tag.log, card.log, 'the tag follows too')
})
test('a day style, or one without blip:theme, gives the plain classes', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.equal(ml.popups[0].opts.className, 'blip-card')
})
test('a lookup that finds nothing says so in the card, and so does a cached miss', async () => {
  fakeDocument(); mockFetch((url) => (url.includes('overpass') ? ok({ elements: [] }) : ok({ query: { geosearch: [] } })))
  const map = fakeMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map, { details: true })
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  let status = find(ml.popups[0].content, 'blip-card__status')
  assert.equal(status.textContent, 'No more details found for this place.')
  assert.equal(find(ml.popups[0].content, 'blip-card__loading'), undefined)
  map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
  status = find(openPopups(ml)[0].content, 'blip-card__status')
  assert.equal(status?.textContent, 'No more details found for this place.')
})
test('a failed lookup says the details could not be loaded', async () => {
  fakeDocument(); const dbg = quietDebug()
  try {
    mockFetch(() => { throw new TypeError('Failed to fetch') }); const map = fakeMap(); const ml = fakeMaplibre()
    enableInteraction(ml, map, { details: true })
    map.fire('click', 'poi-general', clickEvent(watArun)); await flush()
    assert.equal(find(ml.popups[0].content, 'blip-card__status').textContent, "Couldn't load details right now.")
  } finally { dbg.restore() }
})
test('a diffed style change (style.load, sources kept) does not forget the selected glow', () => {
  fakeDocument(); const map = stateMap(); const ml = fakeMaplibre()
  const ui = enableInteraction(ml, map, hlLayers)
  map.fire('click', 'hl-area-fill', clickEvent(watPho))
  map.fire('style.load', undefined, {}) // MapLibre 6 fires it after a diffed setStyle too
  ui.close()
  assert.deepEqual(map.states.at(-1), ['hl', 'wat-pho', { selected: false }], 'the glow is cleared on close')
})
test('a title whose longest word is wider than its column (measured) steps down a size; ordinary titles keep theirs', () => {
  fakeDocument(); const map = fakeMap(); const ml = fakeMaplibre()
  // Layout stand-in: a 180 px column; Nunito Black is about 11 px a letter at 18 px, 9 px at 15 px.
  const proto = Object.getPrototypeOf(document.createElement('h3'))
  proto.querySelector = function (sel) { return walk(this).find((e) => e.className.split(' ').includes(sel.slice(1))) ?? null }
  Object.defineProperty(proto, 'clientWidth', { configurable: true, get() { return 180 } })
  Object.defineProperty(proto, 'scrollWidth', { configurable: true, get() {
    const scale = this.className.includes('--long') ? 15 / 18 : 1
    const wordPx = (w) => [...w].reduce((sum, ch) => sum + (/[iIl]/.test(ch) ? 4 : 11), 0) * scale
    const widest = Math.max(...this.textContent.split(/\s+/).map(wordPx))
    return this.style.overflowWrap === 'normal' ? Math.max(180, widest) : 180
  } })
  try {
    enableInteraction(ml, map)
    const wat = (name) => ({ properties: { class: 'place_of_worship', 'name:en': name }, geometry: { type: 'Point', coordinates: [100.49, 13.74] } })
    const titleOf = () => walk(openPopups(ml)[0].content).find((e) => e.tagName === 'H3')
    map.fire('click', 'poi-general', clickEvent(wat('Wat Phra Chettuphon Wimon Mangkhalaram Ratchaworamahawihan')))
    assert.equal(titleOf().className, 'blip-card__title blip-card__title--long')
    assert.equal(titleOf().style.overflowWrap, '', 'back to the CSS rule')
    map.fire('click', 'poi-general', clickEvent(wat('Wat Mahannapharam Worawihan')))
    assert.equal(titleOf().className, 'blip-card__title', '13 letters fit at 18 px')
    map.fire('click', 'poi-general', clickEvent(wat('Iiiiiiiiiiiiiiiiiii Lane')))
    assert.equal(titleOf().className, 'blip-card__title', 'many letters, but narrow ones: width decides, not the count')
  } finally {
    delete proto.querySelector; delete proto.clientWidth; delete proto.scrollWidth
  }
})

// --- the click that ends a touch long-press (event-based) ---
// A container that records capture listeners and dispatches DOM-like events through them.
const liftMap = () => {
  const map = fakeMap()
  const listeners = []
  map.container.addEventListener = (type, fn, opts) => listeners.push({ type, fn, opts })
  map.container.removeEventListener = (type, fn) => { const i = listeners.findIndex((l) => l.type === type && l.fn === fn); if (i >= 0) listeners.splice(i, 1) }
  map.listeners = listeners
  map.dom = (type, extra = {}) => {
    const ev = { type, stopped: 0, target: map.canvas, stopPropagation() { ev.stopped++ }, preventDefault() {}, ...extra }
    for (const l of listeners.filter((l) => l.type === type)) l.fn(ev)
    return ev
  }
  map.longPress = (native = false) => {
    map.dom('pointerdown', { pointerType: 'touch' }); map.dom('touchstart', { touches: [{}] })
    map.fire('contextmenu', undefined, { lngLat: { lng: 1, lat: 2 }, originalEvent: { isTrusted: native, preventDefault() {} } })
  }
  map.lift = () => { map.dom('pointerup', { pointerType: 'touch' }); map.dom('touchend', { touches: [] }) }
  return map
}
test('the click that ends a long-press is stopped, so the pin card stays and no badge opens; only that one', () => {
  fakeDocument(); const map = liftMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.longPress(); map.lift()
  assert.equal(map.dom('click').stopped, 1)
  assert.match(openPopups(ml)[0].content.textContent, /Dropped pin/)
  assert.equal(map.dom('click').stopped, 0, 'a second click passes')
})
test('a finger held for a long time: the lift click is still stopped (no timer on the hold)', async () => {
  fakeDocument(); const map = liftMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  const now = Date.now; let t = now()
  Date.now = () => t
  try {
    map.longPress()
    t += 5000 // held five seconds
    map.lift()
    t += 20
    assert.equal(map.dom('click').stopped, 1)
  } finally { Date.now = now }
})
test('a lift that sends no click disarms: the next real tap goes through', () => {
  fakeDocument(); const map = liftMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.longPress(); map.lift()
  // no click from the browser; the person taps again
  map.dom('pointerdown', { pointerType: 'touch' }); map.dom('touchstart', { touches: [{}] }); map.lift()
  assert.equal(map.dom('click').stopped, 0)
})
test('a click long after the lift is a new tap and passes', () => {
  fakeDocument(); const map = liftMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  const now = Date.now; let t = now()
  Date.now = () => t
  try { map.longPress(); map.lift(); t += 2000; assert.equal(map.dom('click').stopped, 0) } finally { Date.now = now }
})
test('while armed, a click on the pin card or a zoom button (not the canvas) passes', () => {
  fakeDocument(); const map = liftMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.longPress(); map.lift()
  assert.equal(map.dom('click', { target: { className: 'blip-card__action' } }).stopped, 0)
  map.longPress(); map.lift()
  assert.equal(map.dom('click', { target: { className: 'maplibregl-ctrl-zoom-in' } }).stopped, 0)
})
test('a cancelled touch (scroll, system gesture) disarms', () => {
  fakeDocument(); const map = liftMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.longPress(); map.dom('touchcancel'); map.dom('pointerup', { pointerType: 'touch' })
  assert.equal(map.dom('click').stopped, 0)
})
test("a browser's native long-press contextmenu (trusted, finger down) arms it too", () => {
  fakeDocument(); const map = liftMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.longPress(true); map.lift()
  assert.equal(map.dom('click').stopped, 1)
})
test('a mouse right-click never arms it: the next click passes', () => {
  fakeDocument(); const map = liftMap(); const ml = fakeMaplibre()
  enableInteraction(ml, map)
  map.dom('pointerdown', { pointerType: 'mouse' })
  map.fire('contextmenu', undefined, { lngLat: { lng: 1, lat: 2 }, originalEvent: { isTrusted: true, preventDefault() {} } })
  map.dom('pointerup', { pointerType: 'mouse' })
  assert.equal(map.dom('click').stopped, 0)
  map.fire('click', 'poi-transit', clickEvent(siam))
  assert.match(openPopups(ml)[0].content.textContent, /Siam/)
})
test('destroy() removes every guard listener; pins: false adds none', () => {
  fakeDocument(); let map = liftMap()
  const ui = enableInteraction(fakeMaplibre(), map)
  assert.ok(map.listeners.length >= 4)
  assert.ok(map.listeners.every((l) => l.opts.capture === true))
  ui.destroy()
  assert.equal(map.listeners.length, 0)
  map = liftMap(); enableInteraction(fakeMaplibre(), map, { pins: false })
  assert.equal(map.listeners.length, 0)
})
