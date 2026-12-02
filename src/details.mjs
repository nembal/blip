// Place details for a tapped badge, from OpenStreetMap (Overpass API) and
// Wikipedia: opening hours, website, cuisine, phone, a summary and a photo.
// Everything here is fetched at runtime from third parties, so every value is
// untrusted: URLs are checked here and again by the renderer in interact.mjs.
//
// fetchPlaceDetails never throws for network trouble: a failed, slow or
// malformed response counts as "nothing found".

/** Sent as Api-User-Agent on Wikipedia requests (browsers do not let a page set User-Agent). Keep equal to package.json. */
export const VERSION = '0.5.0'
const WIKI_HEADERS = Object.freeze({ 'Api-User-Agent': `blip-map-style/${VERSION} (https://github.com/nembal/blip)` })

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

const NO_SLASH_SCHEMES = /^(?:javascript|data|vbscript|mailto|tel|sms|file|about|blob|urn|news|geo|intent|ws|wss):/i

/** The URL as a string if it parses and is http: or https:, else null. With addScheme, a bare 'example.com' gets https://. */
export function safeHttpUrl(value, { addScheme = false } = {}) {
  if (typeof value !== 'string') return null
  let s = value.trim()
  if (s === '') return null
  // 'example.com:8080' is a host and port, not a scheme: a prefix counts as a
  // scheme only before '//' or when it is one that never takes '//'.
  if (addScheme && !/^[a-z][a-z0-9+.-]*:\/\//i.test(s) && !NO_SLASH_SCHEMES.test(s)) s = `https://${s}`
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

// Thrown for an HTTP error, so callers can tell a 404 from a 503.
class HttpError extends Error {
  constructor(status) { super(`HTTP ${status}`); this.status = status }
}

// One request on the lookup's shared signal (the card's signal plus the deadline).
async function getJson(url, init, signal) {
  const res = await fetch(url, { ...init, signal })
  if (!res || !res.ok) throw new HttpError(res?.status)
  return res.json()
}

/** Options with undefined keys dropped, merged over the defaults; a bad value falls back to its default. */
export function detailsSettings(options) {
  const given = Object.fromEntries(Object.entries(options ?? {}).filter(([, v]) => v !== undefined))
  const o = { ...DETAILS_DEFAULTS, ...given }
  if (!LANG.test(String(o.lang))) o.lang = DETAILS_DEFAULTS.lang
  o.lang = o.lang.toLowerCase()
  if (!(typeof o.timeoutMs === 'number' && Number.isFinite(o.timeoutMs) && o.timeoutMs > 0)) o.timeoutMs = DETAILS_DEFAULTS.timeoutMs
  if (!safeHttpUrl(o.overpassUrl)) o.overpassUrl = DETAILS_DEFAULTS.overpassUrl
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

const underscore = (title) => title.replace(/ /g, '_')
const summaryUrl = (lang, title) => `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(underscore(title))}`
const articleUrl = (lang, title) => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(underscore(title))}`
const onWikipedia = (href) => {
  const u = safeHttpUrl(href)
  return u && new URL(u).protocol === 'https:' && new URL(u).hostname.toLowerCase().endsWith('.wikipedia.org') ? u : null
}

/**
 * The file page for a Wikimedia image URL (upload. or thumb.wikimedia.org): Commons for
 * /wikipedia/commons/…, else null (a wiki's local file; credit the article).
 */
export function commonsFilePage(src) {
  let u
  try { u = new URL(src) } catch { return null }
  const host = u.hostname.toLowerCase()
  if (u.protocol !== 'https:' || !host.endsWith('.wikimedia.org')) return null // upload. or thumb.
  const parts = u.pathname.split('/').filter(Boolean) // wikipedia, commons, [thumb], a, a1, File.jpg, [320px-File.jpg]
  if (parts[0] !== 'wikipedia' || parts[1] !== 'commons') return null
  const rest = parts[2] === 'thumb' ? parts.slice(3) : parts.slice(2)
  const file = rest[2]
  if (!file || !/^[0-9a-f]$/i.test(rest[0] ?? '') || !/^[0-9a-f]{2}$/i.test(rest[1] ?? '')) return null
  return `https://commons.wikimedia.org/wiki/File:${file}`
}

// The Overpass QL server timeout, in whole seconds: under our own deadline, at most 5.
const qlTimeout = (ms) => Math.max(1, Math.min(5, Math.floor(ms / 1000)))

/**
 * The lookup behind fetchPlaceDetails. Overpass and the Wikipedia geosearch run
 * in parallel under one deadline (timeoutMs) that covers every request; what
 * has arrived by then is kept. An Overpass `wikipedia` tag, when it comes in
 * time, wins over a geosearch match (and may replace one already shown).
 * `onUpdate(details)` is called each time something new arrives.
 *
 * Resolves { details, failed, aborted, osm, osmBackoff }: `failed` when any
 * request errored or ran out of time (so a caller should not cache the
 * result), `aborted` when `signal` fired (write nothing), `osm` is 'ok',
 * 'failed' or 'off', and `osmBackoff` says the Overpass failure was the kind
 * worth backing off from (network, timeout, HTTP 429 or 5xx, an error remark).
 */
export async function lookupPlaceDetails(info, options, signal, onUpdate) {
  const o = detailsSettings(options)
  const name = str(info?.name)
  const lat = round6(info.lat), lng = round6(wrapLng(info.lng))
  const r = { details: null, failed: false, aborted: false, osm: o.osm ? 'ok' : 'off', osmBackoff: false }
  if (signal?.aborted) { r.aborted = true; r.failed = true; return r }
  if (!name) return r

  // One controller for the whole lookup: the caller's signal or the deadline ends it.
  const ctrl = new AbortController()
  const onAbort = () => ctrl.abort()
  signal?.addEventListener?.('abort', onAbort, { once: true })
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; ctrl.abort() }, o.timeoutMs)
  const live = () => !ctrl.signal.aborted
  const cardAborted = () => Boolean(signal?.aborted)

  let rows = {}
  let wiki = null // { summary?, photo? } now shown
  let wikiFrom = null // 'geo' | 'tag'
  let geoTitle = null, tagTitle = null // the article each branch went for: never fetch one twice
  const compose = () => {
    const d = {}
    if (wiki?.photo) d.photo = wiki.photo
    if (wiki?.summary) d.summary = wiki.summary
    Object.assign(d, rows)
    const credits = []
    if (d.summary) credits.push({ label: 'Summary: Wikipedia (CC BY-SA)', href: d.summary.href })
    if (d.photo) credits.push({ label: `Photo: ${d.photo.credit}`, href: d.photo.href })
    if (Object.keys(rows).length) credits.push({ label: 'Details: © OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' })
    if (credits.length) d.credits = credits
    return Object.keys(d).length ? d : null
  }
  const emit = () => { if (live() && onUpdate) { const d = compose(); if (d) try { onUpdate(d) } catch { /* the caller's problem */ } } }
  const fail = (err) => { if (!cardAborted()) { r.failed = true; r.error ??= err } }

  // Summary and photo of one article; null for a 404 or a disambiguation page.
  const summaryOf = async (lang, title) => {
    let page
    try { page = await getJson(summaryUrl(lang, title), { headers: WIKI_HEADERS }, ctrl.signal) } catch (err) {
      if (err instanceof HttpError && err.status === 404) return null
      throw err
    }
    if (!page || page.type === 'disambiguation') return null
    const href = onWikipedia(page.content_urls?.desktop?.page) ?? articleUrl(lang, title)
    const out = {}
    const text = str(page.extract) && trimSummary(page.extract)
    if (text) out.summary = { text, source: 'Wikipedia', href }
    const src = safePhotoUrl(page.thumbnail?.source)
    if (src) {
      const file = commonsFilePage(page.originalimage?.source) ?? commonsFilePage(src)
      out.photo = file ? { src, alt: '', credit: 'Wikimedia Commons', href: file } : { src, alt: '', credit: 'Wikipedia', href }
    }
    return Object.keys(out).length ? out : null
  }

  const osmBranch = o.osm && (async () => {
    let tag = null
    try {
      const query = `[out:json][timeout:${qlTimeout(o.timeoutMs)}];nwr(around:40,${lat},${lng})["name"];out tags center 20;`
      const data = await getJson(o.overpassUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
      }, ctrl.signal)
      // Overpass reports a runtime error (timeout, memory) as HTTP 200 with a remark.
      if (typeof data?.remark === 'string' && /error/i.test(data.remark)) throw Object.assign(new Error(`Overpass: ${data.remark}`), { backoff: true })
      const els = Array.isArray(data?.elements) ? data.elements : []
      // Several elements often share the name (a station node, its platforms, its
      // building): take the one that has the most to show.
      const score = (t) => Object.keys(readOsm(t)).length + (t.wikipedia ? 1 : 0)
      const hit = els
        .filter((e) => e?.tags && ['name', 'name:en', 'name:latin'].some((k) => namesMatch(e.tags[k], name)))
        .reduce((best, e) => (!best || score(e.tags) > score(best.tags) ? e : best), null)
      if (hit) {
        rows = readOsm(hit.tags)
        tag = wikiTag(hit.tags.wikipedia, o.lang)
        if (Object.keys(rows).length) emit()
      }
    } catch (err) {
      if (cardAborted()) return
      r.osm = 'failed'
      r.osmBackoff = timedOut || err?.backoff === true || !(err instanceof HttpError) || err.status === 429 || err.status >= 500
      fail(err)
      return
    }
    if (!o.wikipedia || !tag) return
    try {
      // A tag in another language ('th:…') goes through that article's
      // language links to the `lang` wiki, so the card never mixes languages.
      if (tag.lang !== o.lang) {
        const url = `https://${tag.lang}.wikipedia.org/w/api.php?action=query&prop=langlinks&lllang=${o.lang}&titles=${encodeURIComponent(tag.title)}&format=json&origin=*`
        const data = await getJson(url, { headers: WIKI_HEADERS }, ctrl.signal)
        const pages = Object.values(data?.query?.pages ?? {})
        const link = pages.flatMap((p) => (Array.isArray(p?.langlinks) ? p.langlinks : []))[0]
        const title = str(link?.['*'] ?? link?.title)
        if (!title) return
        tag = { lang: o.lang, title }
      }
      if (geoTitle && namesMatch(geoTitle, tag.title)) return // the geosearch already has this article
      tagTitle = tag.title
      const got = await summaryOf(tag.lang, tag.title)
      if (got && live()) { wiki = got; wikiFrom = 'tag'; emit() }
    } catch (err) { fail(err) }
  })()

  const geoBranch = o.wikipedia && (async () => {
    try {
      const url = `https://${o.lang}.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${lat}|${lng}&gsradius=150&gslimit=8&format=json&origin=*`
      const data = await getJson(url, { headers: WIKI_HEADERS }, ctrl.signal)
      const titles = (Array.isArray(data?.query?.geosearch) ? data.query.geosearch : []).map((g) => g?.title).filter((t) => typeof t === 'string')
      const n = normaliseName(name)
      const title = titles.find((t) => namesMatch(t, name)) ??
        (n.length >= 4 ? titles.find((t) => normaliseName(t).includes(n)) : undefined)
      if (!title || wikiFrom === 'tag' || (tagTitle && namesMatch(tagTitle, title))) return
      geoTitle = title
      const got = await summaryOf(o.lang, title)
      if (got && wikiFrom !== 'tag' && live()) { wiki = got; wikiFrom = 'geo'; emit() }
    } catch (err) { fail(err) }
  })()

  await Promise.all([osmBranch, geoBranch])
  clearTimeout(timer)
  signal?.removeEventListener?.('abort', onAbort)
  if (cardAborted()) { r.aborted = true; r.failed = true; r.osmBackoff = false; return r }
  r.details = compose()
  return r
}

/**
 * Details for a named place at lng/lat from OpenStreetMap and Wikipedia, or
 * null when nothing matches (or the network fails). `signal` cancels it.
 */
export async function fetchPlaceDetails(info, options = {}, signal) {
  return (await lookupPlaceDetails(info, options, signal)).details
}
