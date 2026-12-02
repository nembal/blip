import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  fetchPlaceDetails, lookupPlaceDetails, namesMatch, normaliseName, safeHttpUrl, safePhotoUrl, telHref, trimSummary,
  DETAILS_DEFAULTS,
} from '../src/details.mjs'

// --- a fake fetch: routes by URL, records calls, honours the abort signal ---
const savedFetch = Object.getOwnPropertyDescriptor(globalThis, 'fetch')
afterEach(() => { if (savedFetch) Object.defineProperty(globalThis, 'fetch', savedFetch); else delete globalThis.fetch })
export const json = (data) => ({ ok: true, status: 200, json: async () => data })
const mockFetch = (route) => {
  const calls = []
  globalThis.fetch = (url, init = {}) => {
    calls.push({ url: String(url), init })
    return new Promise((resolve, reject) => {
      const signal = init.signal
      if (signal?.aborted) { reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); return }
      signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
      Promise.resolve().then(() => route(String(url), init)).then((r) => { if (r !== 'hang') resolve(r) }, reject)
    })
  }
  return calls
}
const isOverpass = (url) => url.startsWith('https://overpass-api.de/')
const isGeo = (url) => url.includes('list=geosearch')
const isSummary = (url) => url.includes('/api/rest_v1/page/summary/')

const watPho = { name: 'Wat Pho', lng: 100.493, lat: 13.7465 }
const overpass = (tags) => json({ elements: [{ type: 'way', id: 1, tags: { name: 'วัดโพธิ์', 'name:en': 'Other Place' } }, { type: 'way', id: 2, tags }] })
const summary = (extra = {}) => json({
  type: 'standard', title: 'Wat Pho',
  extract: 'Wat Pho is a Buddhist temple complex in Bangkok.',
  thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Wat_Pho.jpg/320px-Wat_Pho.jpg' },
  content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Wat_Pho' } },
  ...extra,
})

// --- pure helpers ---
test('names match ignoring case, surrounding space, punctuation and inner whitespace', () => {
  assert.ok(namesMatch('Wat Pho', '  wat pho '))
  assert.ok(namesMatch("Jay Fai's", 'Jay Fais'))
  assert.ok(namesMatch('Siam Paragon', 'SiamParagon'))
  assert.ok(!namesMatch('Siam', 'Siam Paragon'))
  assert.ok(!namesMatch('', ''))
  assert.equal(normaliseName(' Kope & Co. '), 'kopeco')
})
test('safeHttpUrl keeps only http and https, and adds https:// to a bare host', () => {
  assert.equal(safeHttpUrl('https://example.com/a'), 'https://example.com/a')
  assert.equal(safeHttpUrl('http://example.com'), 'http://example.com/')
  assert.equal(safeHttpUrl('example.com/menu', { addScheme: true }), 'https://example.com/menu')
  assert.equal(safeHttpUrl('www.example.com', { addScheme: true }), 'https://www.example.com/')
  for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,<b>x</b>', 'ftp://x.test/', 'not a url', '', undefined, 42])
    assert.equal(safeHttpUrl(bad, { addScheme: true }), null, String(bad))
  assert.equal(safeHttpUrl('example.com'), null, 'no scheme and no addScheme')
})
test('safePhotoUrl accepts only https images on wikimedia.org', () => {
  assert.equal(safePhotoUrl('https://upload.wikimedia.org/x.jpg'), 'https://upload.wikimedia.org/x.jpg')
  assert.equal(safePhotoUrl('http://upload.wikimedia.org/x.jpg'), null)
  assert.equal(safePhotoUrl('https://evil.test/x.jpg'), null)
  assert.equal(safePhotoUrl('https://wikimedia.org.evil.test/x.jpg'), null)
  assert.equal(safePhotoUrl('https://notwikimedia.org/x.jpg'), null)
  assert.equal(safePhotoUrl('javascript:alert(1)'), null)
})
test('telHref keeps + and digits of the first number only', () => {
  assert.equal(telHref('+66 2 226 0335'), 'tel:+6622260335')
  assert.equal(telHref('+66-2-123-4567;+66 81 000 0000'), 'tel:+6621234567')
  assert.equal(telHref('call us'), null)
  assert.equal(telHref('javascript:alert(1)'), null, 'fewer than 3 digits is no number')
})
test('trimSummary keeps short text, cuts long text at a sentence or word boundary', () => {
  assert.equal(trimSummary('Short.'), 'Short.')
  const sentences = `${'A'.repeat(150)}. ${'B'.repeat(150)}.`
  assert.equal(trimSummary(sentences), `${'A'.repeat(150)}.`)
  const words = Array.from({ length: 60 }, () => 'word').join(' ')
  const cut = trimSummary(words)
  assert.ok(cut.endsWith('…')); assert.ok(cut.length <= 221); assert.doesNotMatch(cut, /wor…$|wo…$|w…$/)
})
test('defaults are frozen and as documented', () => {
  assert.ok(Object.isFrozen(DETAILS_DEFAULTS))
  assert.deepEqual({ ...DETAILS_DEFAULTS }, { osm: true, wikipedia: true, lang: 'en', overpassUrl: 'https://overpass-api.de/api/interpreter', timeoutMs: 6000 })
})

// --- OpenStreetMap ---
test('Overpass: POSTs the around query and reads hours, website, cuisine and phone from the matching element', async () => {
  const calls = mockFetch((url) => isOverpass(url)
    ? overpass({ name: 'วัดโพธิ์', 'name:en': 'Wat Pho', opening_hours: 'Mo-Su 08:00-18:30', 'contact:website': 'watpho.com', cuisine: 'thai;noodle_soup', 'contact:phone': '+66 2 226 0335' })
    : null)
  const d = await fetchPlaceDetails(watPho, { wikipedia: false })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://overpass-api.de/api/interpreter')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.body, 'data=' + encodeURIComponent('[out:json][timeout:8];nwr(around:40,13.7465,100.493)["name"];out tags center 20;'))
  assert.deepEqual(d, { openingHours: 'Mo-Su 08:00-18:30', website: 'https://watpho.com/', cuisine: 'Thai, noodle soup', phone: '+66 2 226 0335' })
})
test('Overpass: website falls back to url; a name mismatch gives nothing', async () => {
  mockFetch(() => overpass({ name: 'Wat Pho', url: 'https://watpho.com' }))
  assert.deepEqual(await fetchPlaceDetails(watPho, { wikipedia: false }), { website: 'https://watpho.com/' })
  mockFetch(() => overpass({ name: 'Wat Arun', opening_hours: '24/7' }))
  assert.equal(await fetchPlaceDetails(watPho, { wikipedia: false }), null)
})
test('Overpass: a javascript: website is dropped', async () => {
  mockFetch(() => overpass({ name: 'Wat Pho', website: 'javascript:alert(1)', opening_hours: '24/7' }))
  assert.deepEqual(await fetchPlaceDetails(watPho, { wikipedia: false }), { openingHours: '24/7' })
})
test('a custom overpassUrl is used', async () => {
  const calls = mockFetch(() => json({ elements: [] }))
  await fetchPlaceDetails(watPho, { wikipedia: false, overpassUrl: 'https://overpass.example/api' })
  assert.equal(calls[0].url, 'https://overpass.example/api')
})

// --- Wikipedia ---
test("OSM's wikipedia tag is used over geosearch", async () => {
  const calls = mockFetch((url) => {
    if (isOverpass(url)) return overpass({ name: 'Wat Pho', wikipedia: 'en:Wat Pho', wikidata: 'Q1059910' })
    if (isSummary(url)) return summary()
    throw new Error(`unexpected ${url}`)
  })
  const d = await fetchPlaceDetails(watPho, {})
  assert.ok(!calls.some((c) => isGeo(c.url)), 'no geosearch')
  assert.equal(calls[1].url, 'https://en.wikipedia.org/api/rest_v1/page/summary/Wat_Pho')
  assert.deepEqual(d.summary, { text: 'Wat Pho is a Buddhist temple complex in Bangkok.', source: 'Wikipedia', href: 'https://en.wikipedia.org/wiki/Wat_Pho' })
  assert.equal(d.photo.src, 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Wat_Pho.jpg/320px-Wat_Pho.jpg')
  assert.equal(d.photo.alt, ''); assert.equal(d.photo.href, 'https://en.wikipedia.org/wiki/Wat_Pho')
  assert.equal(d.photo.credit, 'Wikipedia')
})
test('a wikipedia tag in another language is followed to the lang wiki through its language links', async () => {
  const calls = mockFetch((url) => {
    if (isOverpass(url)) return overpass({ name: 'Wat Pho', wikipedia: 'th:วัดโพธิ์' })
    if (url.includes('prop=langlinks')) return json({ query: { pages: { 1: { title: 'วัดโพธิ์', langlinks: [{ lang: 'en', '*': 'Wat Pho' }] } } } })
    if (isSummary(url)) return summary()
    throw new Error(`unexpected ${url}`)
  })
  const d = await fetchPlaceDetails(watPho, {})
  assert.equal(calls[1].url, `https://th.wikipedia.org/w/api.php?action=query&prop=langlinks&lllang=en&titles=${encodeURIComponent('วัดโพธิ์')}&format=json&origin=*`)
  assert.equal(calls[2].url, 'https://en.wikipedia.org/api/rest_v1/page/summary/Wat_Pho')
  assert.ok(!calls.some((c) => isGeo(c.url)))
  assert.ok(d.summary)
})
test('a foreign wikipedia tag without a lang link falls back to geosearch, never a foreign summary', async () => {
  const calls = mockFetch((url) => {
    if (isOverpass(url)) return overpass({ name: 'Wat Pho', wikipedia: 'th:วัดโพธิ์' })
    if (url.includes('prop=langlinks')) return json({ query: { pages: { 1: { title: 'วัดโพธิ์' } } } })
    if (isGeo(url)) return json({ query: { geosearch: [] } })
    throw new Error(`unexpected ${url}`)
  })
  assert.equal(await fetchPlaceDetails(watPho, {}), null)
  assert.ok(calls.some((c) => isGeo(c.url)))
  assert.ok(!calls.some((c) => c.url.startsWith('https://th.wikipedia.org/api/rest_v1/')))
})
test('a bad language code in the wikipedia tag is ignored', async () => {
  const calls = mockFetch((url) => (isOverpass(url) ? overpass({ name: 'Wat Pho', wikipedia: 'evil.test/x:Wat Pho' }) : isGeo(url) ? json({ query: { geosearch: [] } }) : summary()))
  await fetchPlaceDetails(watPho, {})
  assert.ok(calls.every((c) => !c.url.includes('evil.test')), calls.map((c) => c.url).join('\n'))
})
test('of several elements with the name, the one with the most details wins', async () => {
  mockFetch(() => json({ elements: [
    { type: 'node', tags: { name: 'สยาม', 'name:en': 'Wat Pho' } },
    { type: 'node', tags: { name: 'Wat Pho', opening_hours: '24/7', website: 'https://watpho.com' } },
  ] }))
  assert.deepEqual(await fetchPlaceDetails(watPho, { wikipedia: false }), { openingHours: '24/7', website: 'https://watpho.com/' })
})
test('geosearch: exact match accepted, URL as specified', async () => {
  const calls = mockFetch((url) => {
    if (isGeo(url)) return json({ query: { geosearch: [{ title: 'Grand Palace' }, { title: 'Wat Pho' }] } })
    if (isSummary(url)) return summary()
    return null
  })
  const d = await fetchPlaceDetails(watPho, { osm: false })
  assert.equal(calls[0].url, 'https://en.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=13.7465|100.493&gsradius=150&gslimit=8&format=json&origin=*')
  assert.equal(calls[1].url, 'https://en.wikipedia.org/api/rest_v1/page/summary/Wat_Pho')
  assert.equal(d.summary.text, 'Wat Pho is a Buddhist temple complex in Bangkok.')
})
test('geosearch: containment accepted ("Siam" in "Siam BTS station") but not for names under 4 characters', async () => {
  let calls = mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [{ title: 'Siam Paragon' }, { title: 'Siam BTS station' }] } }) : summary({ title: 'Siam BTS station' })))
  const d = await fetchPlaceDetails({ name: 'Siam', lng: 100.5341, lat: 13.7456 }, { osm: false })
  assert.equal(calls[1].url, 'https://en.wikipedia.org/api/rest_v1/page/summary/Siam_Paragon', 'first containing title, by distance')
  assert.ok(d.summary)
  calls = mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [{ title: 'Wat Pho' }] } }) : summary()))
  assert.equal(await fetchPlaceDetails({ name: 'Wat', lng: 1, lat: 2 }, { osm: false }), null)
  assert.equal(calls.length, 1, 'no summary request for a 3-letter name')
  calls = mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [{ title: 'Bangkok' }] } }) : summary()))
  assert.equal(await fetchPlaceDetails(watPho, { osm: false }), null, 'unrelated title rejected')
})
test('an exact geosearch match wins over an earlier containing one', async () => {
  const calls = mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [{ title: 'Siam Paragon' }, { title: 'Siam (BTS)' }] } }) : summary()))
  await fetchPlaceDetails({ name: 'Siam BTS', lng: 1, lat: 2 }, { osm: false })
  assert.equal(calls[1].url, `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent('Siam_(BTS)')}`)
})
test('a disambiguation page is skipped', async () => {
  mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [{ title: 'Wat Pho' }] } }) : summary({ type: 'disambiguation' })))
  assert.equal(await fetchPlaceDetails(watPho, { osm: false }), null)
})
test('a thumbnail off wikimedia.org is dropped, the summary kept', async () => {
  mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [{ title: 'Wat Pho' }] } }) : summary({ thumbnail: { source: 'https://evil.test/x.jpg' } })))
  const d = await fetchPlaceDetails(watPho, { osm: false })
  assert.equal(d.photo, undefined); assert.ok(d.summary)
})
test('the lang option picks the wiki', async () => {
  const calls = mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [] } }) : null))
  await fetchPlaceDetails(watPho, { osm: false, lang: 'de' })
  assert.match(calls[0].url, /^https:\/\/de\.wikipedia\.org\/w\/api\.php\?/)
})

// --- robustness ---
test('a slow request is aborted after timeoutMs and counts as nothing found', async () => {
  const calls = mockFetch(() => 'hang')
  const t0 = Date.now()
  const r = await lookupPlaceDetails(watPho, { timeoutMs: 30 })
  assert.equal(r.details, null); assert.equal(r.failed, true)
  assert.ok(Date.now() - t0 < 1000)
  assert.equal(calls.length, 2, 'overpass timed out, then the Wikipedia geosearch was tried and timed out too')
  assert.ok(calls.every((c) => c.init.signal.aborted))
})
test('rejected fetches, HTTP errors and bad JSON all resolve to null', async () => {
  mockFetch(() => { throw new TypeError('Failed to fetch') })
  assert.equal(await fetchPlaceDetails(watPho, {}), null)
  mockFetch(() => ({ ok: false, status: 429, json: async () => ({}) }))
  assert.equal(await fetchPlaceDetails(watPho, {}), null)
  mockFetch(() => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <') } }))
  assert.equal(await fetchPlaceDetails(watPho, {}), null)
})
test('an already aborted signal makes no request; aborting mid-way stops the rest', async () => {
  let calls = mockFetch(() => json({ elements: [] }))
  const c = new AbortController(); c.abort()
  const r = await lookupPlaceDetails(watPho, {}, c.signal)
  assert.equal(calls.length, 0); assert.equal(r.aborted, true)
  const c2 = new AbortController()
  calls = mockFetch((url) => { if (isOverpass(url)) { c2.abort(); return 'hang' } return json({ query: { geosearch: [] } }) })
  const r2 = await lookupPlaceDetails(watPho, {}, c2.signal)
  assert.equal(r2.aborted, true); assert.equal(calls.length, 1, 'no Wikipedia request after the abort')
})
test('a found place with nothing useful is a clean negative, not a failure', async () => {
  mockFetch((url) => (isOverpass(url) ? overpass({ name: 'Wat Pho' }) : json({ query: { geosearch: [] } })))
  const r = await lookupPlaceDetails(watPho, {})
  assert.deepEqual(r, { details: null, failed: false, aborted: false })
})
