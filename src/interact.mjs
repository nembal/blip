// Tap and pins: on a mouse, hovering a badge shows its name and a pointer; a
// click or tap opens a game-style card for the badge (or any feature in the
// given layers); a right-click or, on touch, a long-press drops a pin. Pass in the maplibregl namespace so
// this file has no dependency on it.
//
// Card text comes from OpenStreetMap, so it is untrusted: every card is built
// with DOM calls and textContent, never with HTML strings.
import { poiIconFor } from './poi-icons.mjs'

export { poiIconFor }

export const DEFAULT_LAYERS = Object.freeze(['poi-transit', 'poi-general'])

const round6 = (n) => Number(n.toFixed(6))
const wrapLng = (lng) => (lng >= -180 && lng < 180 ? lng : ((((lng + 180) % 360) + 360) % 360) - 180)
const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]'
// Overlays of ours: a press on them is not a press on the map.
const OVERLAY = '.blip-pin, .maplibregl-popup'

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

/** Google Maps URL: a name search at the point, or a plain coordinate search. */
export function googleMapsLink({ name, lng, lat }) {
  const [x, y] = [round6(lng), round6(lat)]
  if (name) return `https://www.google.com/maps/search/${encodeURIComponent(name)}/@${y},${x},17z`
  return `https://www.google.com/maps/search/?api=1&query=${y},${x}`
}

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
    linkFor = googleMapsLink,
    onSelect,
    onPin,
    hoverNames = true,
    cardPadding = { top: 12, right: 12, bottom: 12, left: 12 },
  } = options
  const doc = globalThis.document
  const added = [] // [type, layerId | undefined, fn] for map.off
  const hovered = new Map() // layer id -> { name, lngLat, point } of the named feature under the mouse
  const pins = new Set()
  const openers = new WeakMap() // pin -> opens its card
  let card = null
  let cardAt = null // 'lng,lat' of the open card's feature: no name tag over its own card
  let tag = null, tagText = null
  let lastClick = null
  let destroyed = false
  // Names on hover only for a mouse or pen: a touch has no hover, and a tap opens the card.
  const tagsOn = hoverNames && Boolean(globalThis.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches)

  const on = (type, layer, fn) => {
    if (layer === undefined) map.on(type, fn); else map.on(type, layer, fn)
    added.push([type, layer, fn])
  }

  // The icon folder, read from the style once and again on each style change
  // (setStyle), not on every click.
  const readBase = () => {
    let b = options.iconBase
    if (b === undefined) {
      let root
      try { root = map.getStyle?.()?.metadata?.['blip:base'] } catch { root = undefined }
      if (typeof root !== 'string' || root === '') return ''
      b = `${root}icons/`
    }
    return b.endsWith('/') ? b : `${b}/`
  }
  let iconBase = readBase()
  if (options.iconBase === undefined) on('styledata', undefined, () => { iconBase = readBase() })

  // --- hover: pointer cursor and name tag, only over features with a name ---
  const hideTag = () => { if (tag) tag.remove() }
  function updateHover() {
    // The first layer in `layers` wins, as for clicks.
    const top = layers.map((l) => hovered.get(l)).find(Boolean)
    map.getCanvas().style.cursor = top ? 'pointer' : ''
    if (!tagsOn) return
    if (!top || (top.key !== null && top.key === cardAt)) { hideTag(); return }
    if (!tag) {
      tagText = el('span', 'blip-tag__name')
      tag = new maplibregl.Popup({ className: 'blip-tag', closeButton: false, closeOnClick: false, focusAfterOpen: false, anchor: 'bottom', maxWidth: 'none' })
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

  function close() {
    const c = card
    card = null
    cardAt = null
    if (c) c.remove()
  }

  function openCard(lngLat, content, offset, key = null) {
    close()
    hideTag()
    const popup = new maplibregl.Popup({ className: 'blip-card', maxWidth: '260px', closeButton: true, focusAfterOpen: true, offset, padding: cardPadding })
    let cardEl = null
    popup.on('close', () => {
      if (card === popup) { card = null; cardAt = null }
      restoreFocus(cardEl)
    })
    card = popup
    cardAt = key
    popup.setLngLat(lngLat).setDOMContent(content).addTo(map)
    cardEl = popup.getElement?.() ?? null
    keepInView(cardEl)
    return popup
  }

  // The anchor flip alone can leave a wide card over a corner control (e.g. a
  // pin near the bottom left opens a card that reaches the bottom right), so
  // pan the map just enough to bring the card inside the padded area.
  function keepInView(cardEl) {
    const box = map.getContainer?.()
    if (typeof cardEl?.getBoundingClientRect !== 'function' || typeof box?.getBoundingClientRect !== 'function') return
    const r = cardEl.getBoundingClientRect(), c = box.getBoundingClientRect()
    const pad = { top: 0, right: 0, bottom: 0, left: 0, ...cardPadding }
    const shift = (lo, hi, min, max) => (lo < min ? lo - min : hi > max ? Math.min(hi - max, lo - min) : 0)
    const dx = shift(r.left, r.right, c.left + pad.left, c.right - pad.right)
    const dy = shift(r.top, r.bottom, c.top + pad.top, c.bottom - pad.bottom)
    if (dx || dy) map.panBy([dx, dy], { duration: 250 })
  }

  const cardBody = ({ icon, title, kind, href }) => {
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
    const link = el('a', 'blip-card__action', 'Open in Google Maps')
    link.href = href
    link.target = '_blank'
    link.rel = 'noopener'
    body.append(head, link)
    return body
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
    const { lng, lat, key } = featureAt(feature, e)
    const iconName = poiIconFor(props)
    const base = iconName ? iconBase : ''
    const info = { name, category: categoryLabel(props), icon: iconName || undefined, lng, lat, layer, properties: props }
    openCard([lng, lat], cardBody({
      icon: base ? `${base}${iconName}.svg` : '',
      title: name,
      kind: info.category,
      href: linkFor({ name, lng, lat }),
    }), 18, key)
    if (onSelect) onSelect(info)
  }

  for (const layer of layers) {
    on('mousemove', layer, (e) => {
      const feature = e.features?.[0]
      const name = feature && featureName(feature.properties ?? {})
      if (!name) hovered.delete(layer)
      else {
        const { lng, lat, point, key } = featureAt(feature, e)
        hovered.set(layer, { name, lngLat: [lng, lat], point, key })
      }
      updateHover()
    })
    on('mouseleave', layer, () => { hovered.delete(layer); updateHover() })
    on('click', layer, onClick(layer))
  }
  if (tagsOn) on('dragstart', undefined, hideTag)

  function openPinCard(pin) {
    const lng = wrapLng(pin.lng), lat = pin.lat
    const body = cardBody({ title: 'Dropped pin', kind: `${lat.toFixed(6)}, ${lng.toFixed(6)}`, href: linkFor({ lng, lat }) })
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

  function destroy() {
    if (destroyed) return
    destroyed = true
    for (const [type, layer, fn] of added.splice(0)) {
      if (layer === undefined) map.off(type, fn); else map.off(type, layer, fn)
    }
    doc?.removeEventListener?.('keydown', onKey)
    close()
    clearPins()
    hovered.clear()
    if (tag) { tag.remove(); tag = null }
    map.getCanvas().style.cursor = ''
  }

  return { destroy, dropPin, clearPins, close }
}
