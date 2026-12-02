// Place details for a tapped badge, from OpenStreetMap (Overpass API) and
// Wikipedia: opening hours, website, cuisine, phone, a summary and a photo.
// Everything here is fetched at runtime from third parties, so every value is
// untrusted: URLs are checked here and again by the renderer in interact.mjs.
//
// fetchPlaceDetails never throws for network trouble: a failed, slow or
// malformed response counts as "nothing found".

export const DETAILS_DEFAULTS = Object.freeze({
  osm: true,
  wikipedia: true,
  lang: 'en',
  overpassUrl: 'https://overpass-api.de/api/interpreter',
  timeoutMs: 6000,
})

const round6 = (n) => Number(n.toFixed(6))
const wrapLng = (lng) => (lng >= -180 && lng < 180 ? lng : ((((lng + 180) % 360) + 360) % 360) - 180)
// A Wikipedia language code: 'en', 'zh-yue', 'simple'. Anything else would
// put an OSM tag's text into a host name.
const LANG = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$|^simple$/i

/** Lower case, no accents, no punctuation, symbols or whitespace: 'Kope & Co.' -> 'kopeco'. */
export function normaliseName(s) {
  if (typeof s !== 'string') return ''
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\p{P}\p{S}\s]/gu, '')
}

/** Same name after normaliseName (and not empty). */
export function namesMatch(a, b) {
  const x = normaliseName(a)
  return x !== '' && x === normaliseName(b)
}

/** The URL as a string if it parses and is http: or https:, else null. With addScheme, a bare 'example.com' gets https://. */
export function safeHttpUrl(value, { addScheme = false } = {}) {
  if (typeof value !== 'string') return null
  let s = value.trim()
  if (s === '') return null
  if (addScheme && !/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`
  let url
  try { url = new URL(s) } catch { return null }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (!url.hostname) return null
  return url.href
}

/** An https: image on wikimedia.org (or a subdomain), else null. */
export function safePhotoUrl(value) {
  const href = safeHttpUrl(value)
  if (!href) return null
  const url = new URL(href)
  const host = url.hostname.toLowerCase()
  if (url.protocol !== 'https:') return null
  if (host !== 'wikimedia.org' && !host.endsWith('.wikimedia.org')) return null
  return href
}

/** 'tel:' plus the + and digits of the first number in an OSM phone value; null without at least 3 digits. */
export function telHref(phone) {
  if (typeof phone !== 'string') return null
  const first = phone.split(';')[0]
  const n = first.replace(/[^+0-9]/g, '')
  if ((n.match(/[0-9]/g) ?? []).length < 3) return null
  return `tel:${n}`
}

/** Up to ~max characters: whole sentences if they fill at least half, else whole words and '…'. */
export function trimSummary(text, max = 220) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const head = t.slice(0, max + 1)
  const stop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '))
  if (stop >= max / 2) return head.slice(0, stop + 1)
  const space = head.lastIndexOf(' ')
  const cut = space > 0 ? head.slice(0, space) : t.slice(0, max)
  return `${cut.replace(/[\s,;:.–—-]+$/, '')}…`
}

const prettyCuisine = (v) => {
  const s = v.split(';').map((p) => p.trim().replace(/_/g, ' ')).filter(Boolean).join(', ')
  return s ? s[0].toUpperCase() + s.slice(1) : ''
}
const str = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined)

// One request: aborts with the card's signal or after timeoutMs, whichever
// comes first. Throws on any failure; the caller decides what that means.
async function getJson(url, init, signal, timeoutMs) {
  const ctrl = new AbortController()
  const onAbort = () => ctrl.abort()
  if (signal) {
    if (signal.aborted) ctrl.abort()
    else signal.addEventListener('abort', onAbort, { once: true })
  }
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal })
    if (!res || !res.ok) throw new Error(`HTTP ${res?.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener?.('abort', onAbort)
  }
}

const settings = (options) => {
  const o = { ...DETAILS_DEFAULTS, ...(options ?? {}) }
  if (!LANG.test(String(o.lang))) o.lang = DETAILS_DEFAULTS.lang
  return o
}

function readOsm(tags) {
  const out = {}
  const hours = str(tags.opening_hours)
  if (hours) out.openingHours = hours
  const site = safeHttpUrl(str(tags.website) ?? str(tags['contact:website']) ?? str(tags.url), { addScheme: true })
  if (site) out.website = site
  const cuisine = str(tags.cuisine) && prettyCuisine(tags.cuisine)
  if (cuisine) out.cuisine = cuisine
  const phone = str(tags.phone) ?? str(tags['contact:phone'])
  if (phone) out.phone = phone
  return out
}

// 'en:Wat Pho' -> { lang: 'en', title: 'Wat Pho' }; a bare title takes `lang`.
function wikiTag(value, lang) {
  const v = str(value)
  if (!v) return null
  const i = v.indexOf(':')
  if (i < 0) return { lang, title: v }
  const l = v.slice(0, i).trim(), title = v.slice(i + 1).trim()
  if (!LANG.test(l) || !title) return null
  return { lang: l.toLowerCase(), title }
}

const summaryUrl = (lang, title) => `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`

/**
 * The lookup behind fetchPlaceDetails, with its outcome: `failed` when a
 * request errored or timed out (so a caller may retry later), `aborted` when
 * `signal` fired (write nothing). `details` is null when nothing was found.
 */
export async function lookupPlaceDetails(info, options, signal) {
  const o = settings(options)
  const name = str(info?.name)
  const lat = round6(info.lat), lng = round6(wrapLng(info.lng))
  const r = { details: null, failed: false, aborted: false }
  const stopped = () => { if (signal?.aborted) { r.aborted = true; r.failed = true; return true } return false }
  if (!name || stopped()) return r
  const d = {}
  let wiki = null

  if (o.osm) {
    try {
      const query = `[out:json][timeout:8];nwr(around:40,${lat},${lng})["name"];out tags center 20;`
      const data = await getJson(o.overpassUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
      }, signal, o.timeoutMs)
      const els = Array.isArray(data?.elements) ? data.elements : []
      // Several elements often share the name (a station node, its platforms, its
      // building): take the one that has the most to show.
      const score = (t) => Object.keys(readOsm(t)).length + (t.wikipedia ? 1 : 0)
      const hit = els
        .filter((e) => e?.tags && ['name', 'name:en', 'name:latin'].some((k) => namesMatch(e.tags[k], name)))
        .reduce((best, e) => (!best || score(e.tags) > score(best.tags) ? e : best), null)
      if (hit) {
        Object.assign(d, readOsm(hit.tags))
        wiki = wikiTag(hit.tags.wikipedia, o.lang)
      }
    } catch (err) {
      if (stopped()) return r
      r.failed = true; r.error ??= err
    }
  }

  if (o.wikipedia && !stopped()) {
    try {
      // A tag in another language ('th:…') goes through that article's
      // language links to the `lang` wiki, so the card never mixes languages;
      // with no such link, the geosearch below gets its chance.
      if (wiki && wiki.lang !== o.lang.toLowerCase()) {
        const url = `https://${wiki.lang}.wikipedia.org/w/api.php?action=query&prop=langlinks&lllang=${o.lang}&titles=${encodeURIComponent(wiki.title)}&format=json&origin=*`
        const data = await getJson(url, {}, signal, o.timeoutMs)
        const pages = Object.values(data?.query?.pages ?? {})
        const link = pages.flatMap((p) => (Array.isArray(p?.langlinks) ? p.langlinks : []))[0]
        const title = str(link?.['*'] ?? link?.title)
        wiki = title ? { lang: o.lang.toLowerCase(), title } : null
      }
      if (!wiki) {
        const url = `https://${o.lang}.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${lat}|${lng}&gsradius=150&gslimit=8&format=json&origin=*`
        const data = await getJson(url, {}, signal, o.timeoutMs)
        const titles = (Array.isArray(data?.query?.geosearch) ? data.query.geosearch : []).map((g) => g?.title).filter((t) => typeof t === 'string')
        const n = normaliseName(name)
        const title = titles.find((t) => namesMatch(t, name)) ??
          (n.length >= 4 ? titles.find((t) => normaliseName(t).includes(n)) : undefined)
        if (title) wiki = { lang: o.lang, title }
      }
      if (wiki) {
        const page = await getJson(summaryUrl(wiki.lang, wiki.title), {}, signal, o.timeoutMs)
        if (page && page.type !== 'disambiguation') {
          const href = safeHttpUrl(page.content_urls?.desktop?.page) ?? `https://${wiki.lang}.wikipedia.org/wiki/${encodeURIComponent(wiki.title.replace(/ /g, '_'))}`
          const text = str(page.extract) && trimSummary(page.extract)
          if (text) d.summary = { text, source: 'Wikipedia', href }
          const src = safePhotoUrl(page.thumbnail?.source)
          if (src) d.photo = { src, alt: '', credit: 'Wikipedia', href }
        }
      }
    } catch (err) {
      if (stopped()) return r
      r.failed = true; r.error ??= err
    }
  }

  if (stopped()) return r
  // Key order: photo, summary, then the OSM rows, as the card shows them.
  const ordered = {}
  for (const k of ['photo', 'summary', 'openingHours', 'website', 'cuisine', 'phone']) if (d[k] !== undefined) ordered[k] = d[k]
  r.details = Object.keys(ordered).length ? ordered : null
  return r
}

/**
 * Details for a named place at lng/lat from OpenStreetMap and Wikipedia, or
 * null when nothing matches (or the network fails). `signal` cancels it.
 */
export async function fetchPlaceDetails(info, options = {}, signal) {
  return (await lookupPlaceDetails(info, options, signal)).details
}
