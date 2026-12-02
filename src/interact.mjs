// Tap and pins: a pointer cursor over badges, a game-style card when a badge
// (or any feature in the given layers) is tapped, and pins dropped with a
// right-click or, on touch, a long-press. Pass in the maplibregl namespace so
// this file has no dependency on it.
//
// Card text comes from OpenStreetMap, so it is untrusted: every card is built
// with DOM calls and textContent, never with HTML strings.
import { poiIconFor } from './poi-icons.mjs'

export { poiIconFor }

export const DEFAULT_LAYERS = ['poi-transit', 'poi-general']

const round6 = (n) => Number(n.toFixed(6))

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
  } = options
  const added = [] // [type, layerId | undefined, fn] for map.off
  const hovered = new Set()
  const pins = new Set()
  let card = null
  let lastClick = null
  let destroyed = false

  const on = (type, layer, fn) => {
    if (layer === undefined) map.on(type, fn); else map.on(type, layer, fn)
    added.push([type, layer, fn])
  }
  const setCursor = () => { map.getCanvas().style.cursor = hovered.size ? 'pointer' : '' }

  const iconBase = () => {
    let b = options.iconBase
    if (b === undefined) {
      const root = map.getStyle?.()?.metadata?.['blip:base']
      if (typeof root !== 'string' || root === '') return ''
      b = `${root}icons/`
    }
    return b.endsWith('/') ? b : `${b}/`
  }

  function close() {
    const c = card
    card = null
    if (c) c.remove()
  }

  function openCard(lngLat, content, offset) {
    close()
    const popup = new maplibregl.Popup({ className: 'blip-card', maxWidth: '280px', closeButton: true, focusAfterOpen: true, offset })
    popup.on('close', () => { if (card === popup) card = null })
    card = popup
    popup.setLngLat(lngLat).setDOMContent(content).addTo(map)
    return popup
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

  // A pin element (or a card) under the pointer belongs to us, not to the map.
  const fromOverlay = (e) => {
    const t = e?.originalEvent?.target
    return Boolean(t && typeof t.closest === 'function' && t.closest('.blip-pin, .maplibregl-popup'))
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
    const g = feature.geometry
    const [lng, lat] = g?.type === 'Point' ? g.coordinates : [e.lngLat.lng, e.lngLat.lat]
    const iconName = poiIconFor(props)
    const base = iconName ? iconBase() : ''
    const info = { name, category: categoryLabel(props), icon: iconName || undefined, lng, lat, layer, properties: props }
    openCard([lng, lat], cardBody({
      icon: base ? `${base}${iconName}.svg` : '',
      title: name,
      kind: info.category,
      href: linkFor({ name, lng, lat }),
    }), 18)
    if (onSelect) onSelect(info)
  }

  for (const layer of layers) {
    on('mouseenter', layer, () => { hovered.add(layer); setCursor() })
    on('mouseleave', layer, () => { hovered.delete(layer); setCursor() })
    on('click', layer, onClick(layer))
  }

  function openPinCard(pin) {
    const body = cardBody({ title: 'Dropped pin', kind: `${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}`, href: linkFor({ lng: pin.lng, lat: pin.lat }) })
    const remove = el('button', 'blip-card__action blip-card__action--secondary', 'Remove pin')
    remove.type = 'button'
    remove.addEventListener('click', () => pin.remove())
    body.append(remove)
    return openCard([pin.lng, pin.lat], body, 44)
  }

  function dropPin({ lng, lat }) {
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
    element.addEventListener('click', (ev) => { ev.stopPropagation(); pinCard = openPinCard(pin) })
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
      dropPin({ lng: e.lngLat.lng, lat: e.lngLat.lat })
    })
  }

  const onKey = (e) => { if (e.key === 'Escape' && card) close() }
  const doc = globalThis.document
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
    map.getCanvas().style.cursor = ''
  }

  return { destroy, dropPin, clearPins, close }
}
