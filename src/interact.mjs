// Tap and pins: on a mouse, hovering a badge shows its name and a pointer; a
// click or tap opens a game-style card for the badge (or any feature in the
// given layers); a right-click or, on touch, a long-press drops a pin. Pass in
// the maplibregl namespace so this file has no dependency on it.
//
// Card text comes from OpenStreetMap, so it is untrusted: every card is built
// with DOM calls and textContent, never with HTML strings.
//
// Features of GeoJSON sources that carry an id (e.g. highlights added with
// promoteId: 'id') also get feature-state: `hover` while the mouse is over
// them and `selected` while their card is open, which highlightLayers draws
// as a glow.
//
// A card closes by itself when the place it points at is gone: moved off
// screen, or no longer drawn (zoomed out past its layer's minzoom, layer
// hidden or removed). On a night style (metadata 'blip:theme' = 'night') cards
// and tags get the class blip-card--night, which lifts their frame off the
// dark map.
import { poiIconFor } from './poi-icons.mjs'
import { round6, wrapLng } from './geo.mjs'
import { lookupPlaceDetails, detailsSettings, safeHttpUrl, safePhotoUrl, telHref } from './details.mjs'

export { poiIconFor }

export const DEFAULT_LAYERS = Object.freeze(['poi-transit', 'poi-general'])

const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]'
// Overlays of ours: a press on them is not a press on the map.
const OVERLAY = '.blip-pin, .maplibregl-popup'
const ICON_NAME = /^[a-z0-9-]+$/
// A feature's own `icon` property (a Blip icon name), when it is a safe one.
const ownIcon = (props) => (typeof props.icon === 'string' && ICON_NAME.test(props.icon) ? props.icon : '')

/** English name, then romanised, then a highlight title; undefined when none. */
export function featureName(properties = {}) {
  for (const key of ['name:en', 'name:latin', 'title']) {
    const v = properties[key]
    if (typeof v === 'string' && v.trim() !== '') return v
  }
  return undefined
}

/** "subway" -> "Subway", "place_of_worship" -> "Place of worship"; '' when unknown. */
export function categoryLabel(properties = {}) {
  const key = [properties.subclass, properties.class, properties.kind].find((v) => typeof v === 'string' && v !== '')
  if (!key) return ''
  const words = key.replace(/_/g, ' ')
  return words[0].toUpperCase() + words.slice(1)
}

const xy = ({ lng, lat }) => [round6(wrapLng(lng)), round6(lat)]

/** Google Maps URL: a name search at the point, or a plain coordinate search. */
export function googleMapsLink(info) {
  const [x, y] = xy(info)
  if (info.name) return `https://www.google.com/maps/search/${encodeURIComponent(info.name)}/@${y},${x},17z`
  return `https://www.google.com/maps/search/?api=1&query=${y},${x}`
}

/** "Open in…" URL builders, by the names the links option takes. */
export const linkBuilders = Object.freeze({
  apple: (info) => {
    const [x, y] = xy(info)
    return `https://maps.apple.com/?ll=${y},${x}&q=${encodeURIComponent(info.name ?? 'Dropped pin')}`
  },
  google: googleMapsLink,
  osm: (info) => {
    const [x, y] = xy(info)
    return `https://www.openstreetmap.org/?mlat=${y}&mlon=${x}#map=18/${y}/${x}`
  },
})
const LINK_LABELS = { apple: 'Apple Maps', google: 'Google Maps', osm: 'OpenStreetMap' }
export const DEFAULT_LINKS = Object.freeze(['apple', 'google', 'osm'])

let warnedLinkFor = false

// The links option as [{ label, href }]; mistakes throw at enable time.
function resolveLinks(links, linkFor) {
  if (!Array.isArray(links)) throw new TypeError('blip interact: links must be an array, e.g. [\'apple\', \'google\', \'osm\']')
  if (linkFor && !links.includes('google') && !warnedLinkFor) {
    warnedLinkFor = true
    console.warn("blip interact: linkFor (deprecated) only replaces the 'google' link, and links has none: it is ignored. Use a custom { label, href } in links instead.")
  }
  return links.map((l) => {
    if (typeof l === 'string') {
      if (!Object.hasOwn(linkBuilders, l)) throw new Error(`blip interact: unknown link "${l}" (use 'apple', 'google', 'osm' or { label, href })`)
      return { label: LINK_LABELS[l], href: l === 'google' && linkFor ? linkFor : linkBuilders[l] }
    }
    if (!l || typeof l.label !== 'string' || typeof l.href !== 'function') throw new TypeError('blip interact: a custom link needs { label: string, href: (info) => string }')
    return { label: l.label, href: l.href }
  })
}

// The details option as { builtin, options } or { fn }, or null when off. Bad values throw at enable time.
function resolveDetails(details) {
  if (details === false || details === undefined || details === null) return null
  if (details === true) return { options: detailsSettings({}) }
  if (typeof details === 'function') return { fn: details }
  if (typeof details === 'object' && !Array.isArray(details)) {
    const { timeoutMs, overpassUrl } = details
    if (timeoutMs !== undefined && !(typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0))
      throw new TypeError(`blip interact: details.timeoutMs must be a positive number of milliseconds, got ${String(timeoutMs)}`)
    if (overpassUrl !== undefined && !safeHttpUrl(overpassUrl))
      throw new TypeError(`blip interact: details.overpassUrl must be an http(s) URL, got ${String(overpassUrl)}`)
    return { options: detailsSettings(details) }
  }
  throw new TypeError('blip interact: details must be true, false, an options object or a function')
}

// Overpass backoff: after a failure, skip it for 60 s, doubling up to 15 min; a success resets it.
const BACKOFF_FIRST_MS = 60_000
const BACKOFF_MAX_MS = 15 * 60_000

const CARD_WIDTH = '300px'
const NIGHT = 'blip-card--night'
const LIFT_CLICK_MS = 500 // the click a lift causes follows it at once; a later click is a new tap
const NOTHING_FOUND = 'No more details found for this place.'
const LOOKUP_FAILED = "Couldn't load details right now."

const el = (tag, className, text) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

export function enableInteraction(maplibregl, map, options = {}) {
  const {
    layers = DEFAULT_LAYERS,
    pins: pinsOn = true,
    linkFor,
    links = DEFAULT_LINKS,
    details,
    onSelect,
    onPin,
    hoverNames = true,
    cardPadding = { top: 12, right: 12, bottom: 12, left: 12 },
    autoClose = true,
  } = options
  const linkers = resolveLinks(links, linkFor)
  const detailsMode = resolveDetails(details)
  const cache = new Map() // 'name|lat|lng' -> details or null, for the life of the interaction
  let osmFailures = 0, osmUntil = 0
  let inflight = null // AbortController of the open card's details lookup
  const doc = globalThis.document
  const added = [] // [type, layerId | undefined, fn] for map.off
  const hovered = new Map() // layer id -> { name, lngLat, point } of the named feature under the mouse
  const pins = new Set()
  const openers = new WeakMap() // pin -> opens its card
  let card = null
  let cardAt = null // 'lng,lat' of the open card's feature: no name tag over its own card
  let cardPlace = null // { lngLat, layer } the open card points at, for autoClose
  let tag = null, tagText = null
  let lastClick = null
  // A touch long-press drops a pin, and the browser may then send a click for
  // the same lift (see liftGuard below).
  let fingers = 0 // touches on the map right now
  let lift = 'idle' // 'held': a long-press dropped a pin, finger still down; 'lifted': waiting for its click
  let liftedAt = 0
  let destroyed = false
  const lit = { hover: null, selected: null } // { source, id } of the feature in each state, or null
  // Names on hover only for a mouse or pen: a touch has no hover, and a tap opens the card.
  const tagsOn = hoverNames && Boolean(globalThis.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches)

  const on = (type, layer, fn) => {
    if (layer === undefined) map.on(type, fn); else map.on(type, layer, fn)
    added.push([type, layer, fn])
  }

  // The icon folder and the theme, read from the style once and again on each
  // style change (setStyle), not on every click.
  const readMeta = () => {
    try { return map.getStyle?.()?.metadata } catch { return undefined }
  }
  const baseFrom = (meta) => {
    let b = options.iconBase
    if (b === undefined) {
      const root = meta?.['blip:base']
      if (typeof root !== 'string' || root === '') return ''
      b = `${root}icons/`
    }
    return b.endsWith('/') ? b : `${b}/`
  }
  // Night styles get a lighter card frame (blip-card--night in interact.css).
  const nightFrom = (meta) => meta?.['blip:theme'] === 'night'
  const meta0 = readMeta()
  let iconBase = baseFrom(meta0)
  let night = nightFrom(meta0)
  const themed = (className) => (night ? `${className} ${NIGHT}` : className)
  const retheme = (popup) => {
    if (!popup) return
    if (night) popup.addClassName?.(NIGHT); else popup.removeClassName?.(NIGHT)
  }
  on('styledata', undefined, () => {
    const meta = readMeta()
    iconBase = baseFrom(meta)
    const was = night
    night = nightFrom(meta)
    if (night !== was) { retheme(card); retheme(tag) }
    closeIfAway()
  })

  // --- feature-state: only for GeoJSON features with an id. Vector-tile POIs
  // have no stable ids, and a source may be gone after setStyle: both are skipped.
  const stateTarget = (feature, layer) => {
    if (feature?.id === undefined || feature.id === null) return null
    try {
      const source = feature.source ?? map.getLayer?.(layer)?.source
      if (typeof source !== 'string' || map.getSource?.(source)?.type !== 'geojson') return null
      return { source, id: feature.id }
    } catch { return null }
  }
  const sameTarget = (a, b) => a === b || Boolean(a && b && a.source === b.source && a.id === b.id)
  // MapLibre does not throw for a missing source: it fires an error event. So
  // every read and write checks the source first.
  const hasSource = (t) => { try { return Boolean(map.getSource?.(t.source)) } catch { return false } }
  const write = (t, key, on) => {
    if (!hasSource(t)) return
    try { map.setFeatureState?.({ source: t.source, id: t.id }, { [key]: on }) } catch { /* nothing to do */ }
  }
  // Is the state still set? It is gone after removeSource/addSource or a diffed setStyle.
  const stillLit = (t, key) => {
    if (typeof map.getFeatureState !== 'function') return true
    if (!hasSource(t)) return false
    try { return map.getFeatureState({ source: t.source, id: t.id })?.[key] === true } catch { return false }
  }
  function setLit(key, target) {
    const prev = lit[key]
    if (sameTarget(prev, target) && (!target || stillLit(target, key))) return
    lit[key] = target
    if (prev && !sameTarget(prev, target)) write(prev, key, false)
    if (target) write(target, key, true)
  }

  // setStyle drops the sources and their states: forget ours, so the same
  // feature lights up again once the host re-adds its source.
  // A diffed setStyle (MapLibre 6 fires style.load for it too) keeps the
  // sources and their states: those are kept, or closing the card would leave
  // its glow on.
  on('style.load', undefined, () => {
    for (const key of ['hover', 'selected']) if (lit[key] && !stillLit(lit[key], key)) lit[key] = null
    hovered.clear()
    updateHover()
  })

  // --- hover: pointer cursor and name tag, only over features with a name ---
  const hideTag = () => { if (tag) tag.remove() }
  function updateHover() {
    // The first layer in `layers` wins, as for clicks. Any highlight with an id
    // glows; only a named one gets the pointer and the tag.
    const under = layers.map((l) => hovered.get(l)).filter(Boolean)
    setLit('hover', under[0]?.target ?? null)
    const top = under.find((h) => h.name)
    map.getCanvas().style.cursor = top ? 'pointer' : ''
    if (!tagsOn) return
    if (!top || (top.key !== null && top.key === cardAt)) { hideTag(); return }
    if (!tag) {
      tagText = el('span', 'blip-tag__name')
      tag = new maplibregl.Popup({ className: themed('blip-tag'), closeButton: false, closeOnClick: false, focusAfterOpen: false, anchor: 'bottom', maxWidth: 'none' })
      tag.setDOMContent(tagText)
    }
    tagText.textContent = top.name
    tag.setOffset?.(top.point ? 26 : 14)
    tag.setLngLat(top.lngLat)
    if (!tag.isOpen?.()) tag.addTo(map)
  }

  const featureAt = (feature, e) => {
    const g = feature.geometry
    const point = g?.type === 'Point'
    const [lng, lat] = point ? g.coordinates : [e.lngLat.lng, e.lngLat.lat]
    return { lng, lat, point, key: point ? `${lng},${lat}` : null }
  }

  // Focus goes back to the map when the card that held it closes.
  const restoreFocus = (cardEl) => {
    const a = doc?.activeElement
    if (!a || a === doc.body || cardEl?.contains?.(a)) map.getCanvas().focus?.()
  }

  const abortDetails = () => { if (inflight) { inflight.abort(); inflight = null } }

  function close() {
    abortDetails()
    const c = card
    card = null
    cardAt = null
    cardPlace = null
    setLit('selected', null)
    if (c) c.remove()
  }

  // Is the open card's place gone from view? Off screen, or its layer no longer
  // drawn at this zoom (below minzoom, at or past maxzoom, hidden or removed).
  // Maps without project() or getLayer() (older or partial) are left alone.
  function placeGone({ lngLat, layer }) {
    const box = map.getContainer?.()
    const w = box?.clientWidth, h = box?.clientHeight
    if (typeof map.project === 'function' && w > 0 && h > 0) {
      let p = null
      try { p = map.project(lngLat) } catch { p = null }
      if (p && (p.x < 0 || p.y < 0 || p.x > w || p.y > h)) return true
    }
    if (layer && typeof map.getLayer === 'function') {
      let l
      try { l = map.getLayer(layer) } catch { return false }
      if (!l) return true
      let hidden = false
      try { hidden = map.getLayoutProperty?.(layer, 'visibility') === 'none' } catch { hidden = false }
      if (hidden) return true
      const z = map.getZoom?.()
      if (typeof z === 'number' && ((typeof l.minzoom === 'number' && z < l.minzoom) || (typeof l.maxzoom === 'number' && z >= l.maxzoom))) return true
    }
    return false
  }
  function closeIfAway() {
    if (autoClose && card && cardPlace && placeGone(cardPlace)) close()
  }
  if (autoClose) on('moveend', undefined, closeIfAway)

  function openCard(lngLat, content, offset, key = null, target = null, layer = null) {
    close()
    hideTag()
    const popup = new maplibregl.Popup({ className: themed('blip-card'), maxWidth: CARD_WIDTH, closeButton: true, focusAfterOpen: true, offset, padding: cardPadding })
    let cardEl = null
    popup.on('close', () => {
      if (card === popup) { card = null; cardAt = null; cardPlace = null; abortDetails(); setLit('selected', null) }
      restoreFocus(cardEl)
    })
    card = popup
    cardAt = key
    cardPlace = { lngLat, layer }
    setLit('selected', target)
    popup.setLngLat(lngLat).setDOMContent(content).addTo(map)
    cardEl = popup.getElement?.() ?? null
    fitTitle(content)
    keepInView(cardEl)
    return popup
  }

  // Titles wrap between words. A single word wider than the title column (a
  // long romanised temple name, a German compound) first steps the title down
  // a size; only a word that is still too wide then breaks (CSS overflow-wrap).
  // Measured, not guessed from the letter count, once the card is laid out.
  function fitTitle(body) {
    const h = body?.querySelector?.('.blip-card__title')
    if (!h || typeof h.scrollWidth !== 'number' || !(h.clientWidth > 0)) return
    h.style.overflowWrap = 'normal' // measure the words whole
    if (h.scrollWidth > h.clientWidth + 1) h.className = 'blip-card__title blip-card__title--long'
    h.style.overflowWrap = ''
  }

  // The anchor flip alone can leave a wide card over a corner control (e.g. a
  // pin near the bottom left opens a card that reaches the bottom right), so
  // pan the map just enough to bring the card inside the padded area.
  // The popup may flip its anchor while the map moves, so after a pan the card
  // is checked once more when the move ends (once only: it cannot loop).
  function keepInView(cardEl, recheck = true) {
    const box = map.getContainer?.()
    if (typeof cardEl?.getBoundingClientRect !== 'function' || typeof box?.getBoundingClientRect !== 'function') return
    const r = cardEl.getBoundingClientRect(), c = box.getBoundingClientRect()
    const pad = { top: 0, right: 0, bottom: 0, left: 0, ...cardPadding }
    const shift = (lo, hi, min, max) => (lo < min ? lo - min : hi > max ? Math.min(hi - max, lo - min) : 0)
    const dx = shift(r.left, r.right, c.left + pad.left, c.right - pad.right)
    const dy = shift(r.top, r.bottom, c.top + pad.top, c.bottom - pad.bottom)
    if (!dx && !dy) return
    map.panBy([dx, dy], { duration: 250 })
    if (recheck && typeof map.once === 'function') {
      const shown = card
      map.once('moveend', () => { if (card && card === shown) keepInView(cardEl, false) })
    }
  }

  const linkRow = (info) => {
    if (!linkers.length) return null
    const row = el('div', 'blip-card__links')
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', 'Open in')
    row.append(el('p', 'blip-card__label', 'Open in'))
    for (const { label, href } of linkers) {
      // A builder that throws, or returns anything but an http(s) URL, loses its button, not the card.
      let url = null
      try { url = safeHttpUrl(href(info)) } catch { url = null }
      if (!url) continue
      const a = el('a', 'blip-card__action blip-card__link', label)
      a.href = url
      a.target = '_blank'
      a.rel = 'noopener'
      row.append(a)
    }
    return row.children.length > 1 ? row : null
  }

  const cardBody = ({ icon, title, kind, note, info, slot }) => {
    const body = el('div', 'blip-card__body')
    const head = el('div', 'blip-card__head')
    if (icon) {
      const img = el('img', 'blip-card__badge')
      img.src = icon
      img.alt = ''
      img.width = 40
      img.height = 40
      head.append(img)
    }
    const text = el('div', 'blip-card__text')
    text.append(el('h3', 'blip-card__title', title))
    if (kind) text.append(el('p', 'blip-card__kind', kind))
    head.append(text)
    body.append(head)
    if (note) body.append(el('p', 'blip-card__note', note))
    if (slot) body.append(slot)
    const row = linkRow(info)
    if (row) body.append(row)
    return body
  }

  // --- details: filled into the open card when they arrive ---
  const externalLink = (className, text, href) => {
    const a = el('a', className, text)
    a.href = href
    a.target = '_blank'
    a.rel = 'noopener'
    return a
  }

  // Every value is untrusted (third-party data or an integrator's fetcher):
  // text via textContent, links re-checked here. Called again as more arrives:
  // the slot is redrawn, the photo and credits elements are reused, and the
  // head and link row are never touched.
  function renderDetails(body, slot, view, d, pending) {
    const photoSrc = safePhotoUrl(d?.photo?.src)
    if (photoSrc) {
      if (!view.photo) {
        view.photo = el('img', 'blip-card__photo')
        view.photo.loading = 'lazy'
        view.photo.decoding = 'async'
        body.prepend(view.photo) // first, as it is drawn: above the head
      }
      if (view.photo.src !== photoSrc) view.photo.src = photoSrc
      view.photo.alt = typeof d.photo.alt === 'string' ? d.photo.alt : ''
    } else if (view.photo) { view.photo.remove(); view.photo = null }

    const items = []
    const summaryText = typeof d?.summary?.text === 'string' ? d.summary.text.trim() : ''
    if (summaryText) items.push(el('p', 'blip-card__summary', summaryText))
    const rows = el('dl', 'blip-card__facts')
    const row = (label, value) => {
      const div = el('div', 'blip-card__fact')
      const dd = el('dd')
      dd.append(value)
      div.append(el('dt', '', label), dd)
      rows.append(div)
    }
    const str = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : '')
    if (str(d?.openingHours)) row('Hours', el('span', '', str(d.openingHours)))
    if (str(d?.cuisine)) row('Cuisine', el('span', '', str(d.cuisine)))
    if (str(d?.phone)) {
      const tel = telHref(d.phone)
      const text = str(d.phone.split(';')[0])
      if (tel) { const a = el('a', 'blip-card__inline-link', text); a.href = tel; row('Phone', a) } else row('Phone', el('span', '', text))
    }
    const site = safeHttpUrl(d?.website, { addScheme: true })
    if (site) row('Website', externalLink('blip-card__inline-link', new URL(site).hostname, site))
    if (rows.children.length) items.push(rows)
    if (pending) items.push(view.loading)
    slot.replaceChildren(...items)

    // Credits come with the details: the built-in fetcher lists the sources it
    // shows, a custom function lists its own (none by default).
    const credits = (Array.isArray(d?.credits) ? d.credits : []).filter((c) => typeof c?.label === 'string' && c.label.trim())
    if (credits.length) {
      if (!view.credits) { view.credits = el('p', 'blip-card__credits'); body.append(view.credits) }
      view.credits.replaceChildren(...credits.map((c) => {
        const href = safeHttpUrl(c.href)
        return href ? externalLink('blip-card__credit', c.label.trim(), href) : el('span', 'blip-card__credit', c.label.trim())
      }))
    } else if (view.credits) { view.credits.remove(); view.credits = null }
  }

  // Starts the lookup for a just-opened card. Writes only while that card is
  // still the open one: closing it or opening another aborts the lookup, and a
  // late answer (even from a fetcher that ignores the signal) is dropped.
  function loadDetails(popup, body, slot, info) {
    const key = `${info.name}|${info.lat.toFixed(5)}|${info.lng.toFixed(5)}`
    const view = { photo: null, credits: null, loading: null }
    const draw = (d, pending) => {
      renderDetails(body, slot, view, d, pending)
      keepInView(popup.getElement?.() ?? null)
    }
    // The outcome is always visible: a lookup that found nothing, or failed, says so.
    const say = (text) => {
      const line = el('p', 'blip-card__status', text)
      line.setAttribute('aria-live', 'polite')
      slot.replaceChildren(line)
    }
    if (cache.has(key)) { const d = cache.get(key); if (d) draw(d, false); else say(NOTHING_FOUND); return }
    view.loading = el('p', 'blip-card__loading', 'Loading details…')
    view.loading.setAttribute('aria-live', 'polite')
    slot.append(view.loading)
    const ctrl = new AbortController()
    inflight = ctrl
    const live = () => !ctrl.signal.aborted && card === popup
    const done = (r) => {
      if (!live()) return
      inflight = null
      if (r.failed) console.debug?.('blip: place details unavailable', r.error ?? '')
      if (r.details) draw(r.details, false); else say(r.failed ? LOOKUP_FAILED : NOTHING_FOUND)
    }
    if (detailsMode.fn) {
      Promise.resolve().then(() => detailsMode.fn(info, ctrl.signal)).then(
        (d) => { if (live()) cache.set(key, d ?? null); done({ details: d ?? null, failed: false }) },
        (error) => done({ details: null, failed: true, error }))
      return
    }
    const osmSkipped = detailsMode.options.osm && Date.now() < osmUntil
    const options = osmSkipped ? { ...detailsMode.options, osm: false } : detailsMode.options
    lookupPlaceDetails(info, options, ctrl.signal, (d) => { if (live()) draw(d, true) }).then((r) => {
      if (r.aborted || !live()) return
      if (r.osm === 'ok') { osmFailures = 0; osmUntil = 0 } else if (r.osm === 'failed' && r.osmBackoff) {
        osmUntil = Date.now() + Math.min(BACKOFF_FIRST_MS * 2 ** osmFailures, BACKOFF_MAX_MS)
        osmFailures++
      }
      // A failure, or an answer without Overpass (in its backoff), is not the full story: ask again next time.
      if (!r.failed && !osmSkipped) cache.set(key, r.details)
      done(r)
    }, (error) => done({ details: null, failed: true, error }))
  }

  // Is the press on a pin or a card rather than on the map? Clicks on a pin
  // bubble to the map (its handler stops them, this is the backstop). MapLibre's
  // touch long-press contextmenu is synthetic and has no real target, so it is
  // checked by position too: without that, a long-press on a pin or a card
  // would drop a second pin under it.
  const fromOverlay = (e) => {
    const o = e?.originalEvent
    const t = o?.target
    if (t && typeof t.closest === 'function' && t.closest(OVERLAY)) return true
    if (o && typeof o.clientX === 'number' && typeof doc?.elementFromPoint === 'function') {
      const hit = doc.elementFromPoint(o.clientX, o.clientY)
      if (hit && typeof hit.closest === 'function' && hit.closest(OVERLAY)) return true
    }
    return false
  }

  const onClick = (layer) => (e) => {
    // One click on overlapping layers reaches every layer's handler: the first wins.
    if (e.originalEvent && e.originalEvent === lastClick) return
    if (fromOverlay(e)) return
    const feature = e.features?.[0]
    if (!feature) return
    const props = feature.properties ?? {}
    const name = featureName(props)
    if (!name) return
    lastClick = e.originalEvent ?? null
    const { lng, lat, key, point } = featureAt(feature, e)
    // A feature's own icon (e.g. a highlight's 'stupa') wins over the POI class.
    const iconName = ownIcon(props) || poiIconFor(props)
    const base = iconName ? iconBase : ''
    const note = typeof props.note === 'string' ? props.note.trim() : ''
    const info = { name, category: categoryLabel(props), icon: iconName || undefined, lng, lat, layer, properties: props }
    // Details only for badges (points): a highlight's title is the integrator's, not a place name.
    const slot = detailsMode && point ? el('div', 'blip-card__details') : null
    const body = cardBody({
      icon: base ? `${base}${iconName}.svg` : '',
      title: name,
      kind: info.category,
      note,
      info: { name, lng: wrapLng(lng), lat },
      slot,
    })
    // Points close with their badge layer; lines and areas only when off screen.
    const popup = openCard([lng, lat], body, 18, key, stateTarget(feature, layer), point ? layer : null)
    if (slot) loadDetails(popup, body, slot, { name, lng: wrapLng(lng), lat })
    if (onSelect) onSelect(info)
  }

  for (const layer of layers) {
    on('mousemove', layer, (e) => {
      const feature = e.features?.[0]
      const name = (feature && featureName(feature.properties ?? {})) || null
      const target = feature ? stateTarget(feature, layer) : null
      if (!name && !target) hovered.delete(layer)
      else {
        const { lng, lat, point, key } = featureAt(feature, e)
        hovered.set(layer, { name, lngLat: [lng, lat], point, key, target })
      }
      updateHover()
    })
    on('mouseleave', layer, () => { hovered.delete(layer); updateHover() })
    on('click', layer, onClick(layer))
  }
  if (tagsOn) on('dragstart', undefined, hideTag)

  function openPinCard(pin) {
    const lng = wrapLng(pin.lng), lat = pin.lat
    const body = cardBody({ title: 'Dropped pin', kind: `${lat.toFixed(6)}, ${lng.toFixed(6)}`, info: { lng, lat } })
    const remove = el('button', 'blip-card__action blip-card__action--secondary', 'Remove pin')
    remove.type = 'button'
    remove.addEventListener('click', () => pin.remove())
    body.append(remove)
    return openCard([pin.lng, pin.lat], body, 44)
  }

  function dropPin({ lng, lat }) {
    if (destroyed) return null
    const element = el('button', 'blip-pin')
    element.type = 'button'
    element.setAttribute('aria-label', 'Dropped pin')
    element.append(el('span', 'blip-pin__dot'))
    const marker = new maplibregl.Marker({ element, anchor: 'bottom' }).setLngLat([lng, lat]).addTo(map)
    let pinCard = null
    const pin = {
      lng, lat,
      remove() {
        if (!pins.has(pin)) return
        pins.delete(pin)
        if (pinCard && card === pinCard) close()
        marker.remove()
      },
    }
    // stopPropagation: the map would otherwise see the same click and close the card.
    const open = () => { pinCard = openPinCard(pin) }
    element.addEventListener('click', (ev) => { ev.stopPropagation(); open() })
    openers.set(pin, open)
    pins.add(pin)
    if (onPin) onPin(pin)
    return pin
  }

  function clearPins() {
    for (const pin of [...pins]) pin.remove()
  }

  // MapLibre (6.11+) fires contextmenu for a right-click and for a touch long-press.
  if (pinsOn) {
    on('contextmenu', undefined, (e) => {
      e.originalEvent?.preventDefault?.()
      if (fromOverlay(e)) return
      // A touch long-press: MapLibre's own (a synthetic, untrusted event), or a
      // browser's native one that arrives while a finger is down. A mouse
      // right-click is neither.
      if (e.originalEvent?.isTrusted === false || fingers > 0) lift = 'held'
      const ll = typeof e.lngLat.wrap === 'function' ? e.lngLat.wrap() : e.lngLat
      const pin = dropPin({ lng: ll.lng, lat: ll.lat })
      if (pin) openers.get(pin)() // feedback: the new pin's card opens (and replaces any open card)
    })
  }

  const onKey = (e) => {
    if (e.key !== 'Escape' || !card || e.defaultPrevented) return
    // Escape in a text field elsewhere on the page belongs to that field.
    const a = doc?.activeElement
    const container = map.getContainer?.()
    if (a && typeof a.matches === 'function' && a.matches(EDITABLE) && !container?.contains?.(a)) return
    close()
  }
  doc?.addEventListener?.('keydown', onKey)

  // The click that ends a touch long-press. Browsers may send a click when the
  // finger lifts; it would open the badge under the new pin, or close the
  // pin's card at once (popups close on a map click). So: armed by the
  // long-press, moved on by the lift, and at most the one click that follows
  // that lift at once, on the map canvas itself, is stopped (capture phase on
  // the container, before MapLibre's listeners). A new touch, a cancelled
  // touch or any click disarms it, so a later real tap, a tap on the pin's
  // card or a zoom button, and mouse clicks are never touched. No timer
  // decides how long a finger may be held.
  const box = map.getContainer?.()
  const touchStart = (ev) => { fingers = ev.touches?.length ?? fingers + 1; lift = 'idle' }
  const touchEnd = (ev) => {
    fingers = ev.touches?.length ?? Math.max(0, fingers - 1)
    if (lift === 'held' && fingers === 0) { lift = 'lifted'; liftedAt = Date.now() }
  }
  const touchCancel = () => { fingers = 0; lift = 'idle' }
  // Pointer events cover browsers that send no touch events to the container.
  const pointerDown = (ev) => { if (ev.pointerType === 'touch' && !ev.touches) { if (fingers === 0) fingers = 1; lift = 'idle' } }
  const pointerUp = (ev) => {
    if (ev.pointerType !== 'touch') return
    if (lift === 'held') { fingers = 0; lift = 'lifted'; liftedAt = Date.now() }
  }
  const liftGuard = (ev) => {
    const was = lift
    lift = 'idle'
    if (was !== 'lifted' || Date.now() - liftedAt > LIFT_CLICK_MS) return
    if (ev.target !== map.getCanvas()) return
    ev.stopPropagation()
    ev.preventDefault?.()
  }
  const guards = [['touchstart', touchStart], ['touchend', touchEnd], ['touchcancel', touchCancel],
    ['pointerdown', pointerDown], ['pointerup', pointerUp], ['pointercancel', touchCancel], ['click', liftGuard]]
  if (pinsOn) for (const [type, fn] of guards) box?.addEventListener?.(type, fn, { capture: true, passive: type !== 'click' })

  function destroy() {
    if (destroyed) return
    destroyed = true
    for (const [type, layer, fn] of added.splice(0)) {
      if (layer === undefined) map.off(type, fn); else map.off(type, layer, fn)
    }
    doc?.removeEventListener?.('keydown', onKey)
    if (pinsOn) for (const [type, fn] of guards) box?.removeEventListener?.(type, fn, { capture: true })
    close()
    clearPins()
    hovered.clear()
    setLit('hover', null)
    if (tag) { tag.remove(); tag = null }
    map.getCanvas().style.cursor = ''
  }

  return { destroy, dropPin, clearPins, close }
}
