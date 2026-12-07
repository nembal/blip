// Live player marker: a bold white arrow (or dot, without a compass) on a
// softly pulsing ring, plus an accuracy circle on the map. Pass in the
// maplibregl namespace so this file has no dependency on it.
//
// start() must run inside a tap: iOS only grants compass access in a gesture.
import { player } from './palettes.mjs'
import { firstLabelLayerId } from './overlays.mjs'

export const ACCURACY_SOURCE = 'blip-player-accuracy'
export const ACCURACY_LAYER = 'blip-player-accuracy-fill'
const HIDE_ACCURACY_BELOW_M = 15
const EARTH_R = 6371008.8

const norm = (d) => ((d % 360) + 360) % 360

/**
 * Compass heading of the top of the screen, in degrees clockwise from north, or
 * null when unknown. The sensors report the device's top edge, so pass the
 * screen rotation (screen.orientation.angle, or the legacy window.orientation)
 * to correct for a landscape screen.
 */
export function headingFromOrientation(event, screenAngle = 0) {
  if (typeof event.webkitCompassHeading === 'number') return norm(event.webkitCompassHeading + screenAngle)
  if (event.absolute === true && typeof event.alpha === 'number') return norm(360 - event.alpha + screenAngle)
  return null
}

const screenAngle = () => {
  const a = globalThis.screen?.orientation?.angle
  if (typeof a === 'number') return a
  const legacy = typeof window !== 'undefined' ? window.orientation : undefined
  return typeof legacy === 'number' ? legacy : 0
}

/** Signed degrees to turn from `from` to `to`, in (-180, 180] (180 stays 180). */
export function shortestTurn(from, to) {
  const d = norm(to - from)
  return d > 180 ? d - 360 : d
}

/** A closed GeoJSON polygon approximating a circle of radiusM metres. */
export function circlePolygon(lng, lat, radiusM, steps = 64) {
  const rad = Math.PI / 180
  const lat1 = lat * rad, lng1 = lng * rad, ang = radiusM / EARTH_R
  const ring = []
  for (let i = 0; i < steps; i++) {
    const brg = (i / steps) * 2 * Math.PI
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(ang) + Math.cos(lat1) * Math.sin(ang) * Math.cos(brg))
    const lng2 = lng1 + Math.atan2(Math.sin(brg) * Math.sin(ang) * Math.cos(lat1), Math.cos(ang) - Math.sin(lat1) * Math.sin(lat2))
    ring.push([lng2 / rad, lat2 / rad])
  }
  ring.push(ring[0])
  return { type: 'Polygon', coordinates: [ring] }
}

// Arrowhead: isosceles, 36 px tall. Colours come from CSS custom properties.
const ARROW_SVG =
  '<svg class="blip-player__arrow" viewBox="0 0 44 46" width="44" height="46" aria-hidden="true">' +
  '<path d="M22 5 L36 41 L22 33.5 L8 41 Z" stroke-width="4" stroke-linejoin="round"/></svg>'

export function createPlayerMarker(maplibregl, map, options = {}) {
  const { follow = false, onError, onUpdate } = options
  let watchId = null, marker = null, el = null, position = null
  let following = follow, started = null, stopped = false, runs = 0
  let shown = null, target = null, raf = null // rotation animation state
  let heading = null, hasCompass = false
  let settle = null // resolves the pending start() promise
  const listeners = []

  const fail = (reason) => { if (onError) onError(reason) }

  // Rotation: ease towards the target, always the short way round.
  const frame = () => {
    raf = null
    const d = shortestTurn(shown, target)
    shown = Math.abs(d) < 0.5 ? target : shown + d * 0.3
    marker.setRotation(shown)
    if (shown !== target) schedule()
  }
  const schedule = () => {
    if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(frame)
    else { shown = target; marker.setRotation(shown) }
  }
  const aim = (deg) => {
    if (!marker) return
    if (shown === null) { shown = target = deg; marker.setRotation(deg); return }
    target = shown + shortestTurn(shown, deg) // unwrapped, so it never spins the long way
    if (raf === null) schedule()
  }

  const buildElement = () => {
    el = document.createElement('div')
    el.className = 'blip-player blip-player--dot'
    el.innerHTML = '<span class="blip-player__ring"></span><span class="blip-player__dot"></span>' + ARROW_SVG
    marker = new maplibregl.Marker({ element: el, rotationAlignment: 'map' }).setLngLat([position.lng, position.lat]).addTo(map)
  }
  const showHeading = () => {
    if (!el) return
    if (heading === null) { el.className = 'blip-player blip-player--dot'; return }
    el.className = 'blip-player blip-player--arrow'
    aim(heading)
  }

  const accuracyData = () => ({
    type: 'Feature', properties: {},
    geometry: circlePolygon(position.lng, position.lat, position.accuracy),
  })
  // The accuracy circle survives setStyle: style.load re-adds it.
  const syncAccuracy = () => {
    if (!position || stopped) return
    try {
      if (!map.getSource(ACCURACY_SOURCE)) map.addSource(ACCURACY_SOURCE, { type: 'geojson', data: accuracyData() })
      else map.getSource(ACCURACY_SOURCE).setData(accuracyData())
      if (!map.getLayer(ACCURACY_LAYER)) {
        // Under the labels, so street and place names stay readable.
        map.addLayer({ id: ACCURACY_LAYER, type: 'fill', source: ACCURACY_SOURCE, paint: { 'fill-color': player.accuracy, 'fill-opacity': 0.15 } },
          firstLabelLayerId(map.getStyle()))
      }
      map.setLayoutProperty(ACCURACY_LAYER, 'visibility', position.accuracy < HIDE_ACCURACY_BELOW_M ? 'none' : 'visible')
    } catch { /* style not loaded yet: style.load will retry */ }
  }

  const onFix = (pos) => {
    const c = pos.coords
    position = { lng: c.longitude, lat: c.latitude, accuracy: c.accuracy, heading: null }
    // A compass wins; the GPS course (only while moving) is the fallback.
    if (!hasCompass && typeof c.heading === 'number' && !Number.isNaN(c.heading)) heading = c.heading
    position.heading = heading
    if (!marker) { buildElement(); showHeading() } else marker.setLngLat([position.lng, position.lat])
    syncAccuracy()
    if (following) map.easeTo({ center: [position.lng, position.lat] })
    if (onUpdate) onUpdate({ ...position })
  }
  const onOrientation = (event) => {
    const h = headingFromOrientation(event, screenAngle())
    if (h === null) return
    hasCompass = true
    heading = h
    if (position) position.heading = h
    showHeading()
  }
  const onDragStart = () => { following = false }

  const listen = (name, fn) => { window.addEventListener(name, fn); listeners.push([name, fn]) }

  async function run(id) {
    if (typeof window === 'undefined' || !window.isSecureContext) { fail('insecure'); return false }
    if (typeof navigator === 'undefined' || !navigator.geolocation) { fail('unavailable'); return false }
    let compassOk = true
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      try { compassOk = (await DeviceOrientationEvent.requestPermission()) === 'granted' } catch { compassOk = false }
      // stop() (or stop() then start()) may have happened during the prompt.
      if (stopped || id !== runs) return false
    }
    if (compassOk && typeof window.addEventListener === 'function') {
      listen('deviceorientationabsolute', onOrientation) // Android Chrome
      listen('deviceorientation', onOrientation) // iOS (webkitCompassHeading)
    }
    map.on('dragstart', onDragStart)
    map.on('style.load', syncAccuracy)
    return new Promise((resolve) => {
      settle = (ok) => { settle = null; resolve(ok) }
      watchId = navigator.geolocation.watchPosition(
        (pos) => { onFix(pos); if (settle) settle(true) },
        (err) => {
          const denied = err && err.code === 1
          fail(denied ? 'denied' : 'unavailable')
          // Before the first fix any error ends the run; after it only a denial
          // does (a timeout is transient and the watch keeps trying).
          if (settle || denied) stop() // stop() resolves a pending start() with false
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
      )
      // A synchronous error callback runs before watchId is assigned.
      if (stopped) navigator.geolocation.clearWatch(watchId)
    })
  }

  function stop() {
    stopped = true
    if (watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null }
    for (const [name, fn] of listeners.splice(0)) window.removeEventListener(name, fn)
    if (raf !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf)
    raf = null
    map.off('dragstart', onDragStart)
    map.off('style.load', syncAccuracy)
    if (marker) { marker.remove(); marker = null }
    try {
      if (map.getLayer(ACCURACY_LAYER)) map.removeLayer(ACCURACY_LAYER)
      if (map.getSource(ACCURACY_SOURCE)) map.removeSource(ACCURACY_SOURCE)
    } catch { /* map already gone */ }
    started = null; position = null
    heading = null; hasCompass = false // a later start() begins without the old heading
    if (settle) settle(false)
  }

  return {
    start() {
      if (!started || stopped) { stopped = false; shown = null; started = run(++runs) }
      return started
    },
    stop,
    recenter() {
      if (!position) return
      following = true
      map.flyTo({ center: [position.lng, position.lat], zoom: Math.max(map.getZoom(), 15) })
    },
    getPosition: () => (position ? { ...position } : null),
  }
}
