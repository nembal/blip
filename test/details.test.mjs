import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  fetchPlaceDetails, lookupPlaceDetails, namesMatch, normaliseName, safeHttpUrl, safePhotoUrl, telHref, trimSummary,
  DETAILS_DEFAULTS, commonsFilePage,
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
  assert.equal(safeHttpUrl('example.com:8080', { addScheme: true }), 'https://example.com:8080/', 'a port is not a scheme')
  assert.equal(safeHttpUrl('localhost:3000/menu', { addScheme: true }), 'https://localhost:3000/menu')
  for (const bad of ['mailto:x@y.z', 'tel:123', 'vbscript:x', 'file:///etc/passwd', 'javascript://%0aalert(1)'])
    assert.equal(safeHttpUrl(bad, { addScheme: true }), null, bad)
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
const urls = (calls) => calls.map((c) => c.url)
const noWiki = (url) => (isGeo(url) ? json({ query: { geosearch: [] } }) : null)
test('Overpass: POSTs the around query (server timeout from timeoutMs, at most 5 s) and reads hours, website, cuisine and phone', async () => {
  const calls = mockFetch((url) => isOverpass(url)
    ? overpass({ name: 'วัดโพธิ์', 'name:en': 'Wat Pho', opening_hours: 'Mo-Su 08:00-18:30', 'contact:website': 'watpho.com', cuisine: 'thai;noodle_soup', 'contact:phone': '+66 2 226 0335' })
    : null)
  const d = await fetchPlaceDetails(watPho, { wikipedia: false })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://overpass-api.de/api/interpreter')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.body, 'data=' + encodeURIComponent('[out:json][timeout:5];nwr(around:40,13.7465,100.493)["name"];out tags center 20;'))
  assert.equal(calls[0].init.headers['Api-User-Agent'], undefined, 'no custom header for Overpass (no CORS preflight)')
  assert.deepEqual({ ...d, credits: undefined }, { openingHours: 'Mo-Su 08:00-18:30', website: 'https://watpho.com/', cuisine: 'Thai, noodle soup', phone: '+66 2 226 0335', credits: undefined })
  assert.deepEqual(d.credits, [{ label: 'Details: © OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' }])
  const c2 = mockFetch(() => json({ elements: [] }))
  await fetchPlaceDetails(watPho, { wikipedia: false, timeoutMs: 3000 })
  assert.match(decodeURIComponent(c2[0].init.body), /\[timeout:3\]/)
  const c3 = mockFetch(() => json({ elements: [] }))
  await fetchPlaceDetails(watPho, { wikipedia: false, timeoutMs: 400 })
  assert.match(decodeURIComponent(c3[0].init.body), /\[timeout:1\]/)
})
test('Overpass: website falls back to url; a name mismatch gives nothing', async () => {
  mockFetch(() => overpass({ name: 'Wat Pho', url: 'https://watpho.com' }))
  assert.equal((await fetchPlaceDetails(watPho, { wikipedia: false })).website, 'https://watpho.com/')
  mockFetch(() => overpass({ name: 'Wat Arun', opening_hours: '24/7' }))
  assert.equal(await fetchPlaceDetails(watPho, { wikipedia: false }), null)
})
test('Overpass: a javascript: website is dropped; host:port is a host, not a scheme', async () => {
  mockFetch(() => overpass({ name: 'Wat Pho', website: 'javascript:alert(1)', opening_hours: '24/7' }))
  const d = await fetchPlaceDetails(watPho, { wikipedia: false })
  assert.equal(d.website, undefined); assert.equal(d.openingHours, '24/7')
  mockFetch(() => overpass({ name: 'Wat Pho', website: 'watpho.com:8080/en' }))
  assert.equal((await fetchPlaceDetails(watPho, { wikipedia: false })).website, 'https://watpho.com:8080/en')
})
test('a custom overpassUrl is used; undefined options fall back to the defaults', async () => {
  let calls = mockFetch(() => json({ elements: [] }))
  await fetchPlaceDetails(watPho, { wikipedia: false, overpassUrl: 'https://overpass.example/api' })
  assert.equal(calls[0].url, 'https://overpass.example/api')
  calls = mockFetch(() => json({ elements: [] }))
  await fetchPlaceDetails(watPho, { wikipedia: false, overpassUrl: undefined, timeoutMs: undefined, lang: undefined })
  assert.equal(calls[0].url, 'https://overpass-api.de/api/interpreter')
})
test('Overpass: a runtime-error remark is a failure that asks for backoff, not "nothing found"', async () => {
  mockFetch((url) => (isOverpass(url) ? json({ remark: 'runtime error: Query timed out in "query" at line 1 after 5 seconds.', elements: [{ tags: { name: 'Wat Pho', opening_hours: '24/7' } }] }) : noWiki(url)))
  const r = await lookupPlaceDetails(watPho, {})
  assert.equal(r.failed, true); assert.equal(r.osm, 'failed'); assert.equal(r.osmBackoff, true)
  assert.equal(r.details, null)
})
test('Overpass: 502 and 429 ask for backoff; 400 fails without backoff; success says ok', async () => {
  for (const [status, backoff] of [[502, true], [429, true], [400, false]]) {
    mockFetch((url) => (isOverpass(url) ? { ok: false, status, json: async () => ({}) } : noWiki(url)))
    const r = await lookupPlaceDetails(watPho, {})
    assert.equal(r.failed, true, String(status)); assert.equal(r.osm, 'failed'); assert.equal(r.osmBackoff, backoff, String(status))
  }
  mockFetch((url) => (isOverpass(url) ? json({ elements: [] }) : noWiki(url)))
  const ok = await lookupPlaceDetails(watPho, {})
  assert.equal(ok.osm, 'ok'); assert.equal(ok.failed, false)
  assert.equal((await lookupPlaceDetails(watPho, { osm: false, wikipedia: false })).osm, 'off')
})

// --- Wikipedia ---
const commonsThumb = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Wat_Pho%2C_Bangkok.jpg/320px-Wat_Pho%2C_Bangkok.jpg'
test('summary and photo get separate credits: Wikipedia (CC BY-SA) for the text, the Commons file page for the photo', async () => {
  mockFetch((url) => (isOverpass(url) ? json({ elements: [] }) : isGeo(url) ? json({ query: { geosearch: [{ title: 'Wat Pho' }] } }) : summary({ thumbnail: { source: commonsThumb } })))
  const d = await fetchPlaceDetails(watPho, {})
  assert.deepEqual(d.summary, { text: 'Wat Pho is a Buddhist temple complex in Bangkok.', source: 'Wikipedia', href: 'https://en.wikipedia.org/wiki/Wat_Pho' })
  assert.deepEqual(d.photo, { src: commonsThumb, alt: '', credit: 'Wikimedia Commons', href: 'https://commons.wikimedia.org/wiki/File:Wat_Pho%2C_Bangkok.jpg' })
  assert.deepEqual(d.credits, [
    { label: 'Summary: Wikipedia (CC BY-SA)', href: 'https://en.wikipedia.org/wiki/Wat_Pho' },
    { label: 'Photo: Wikimedia Commons', href: 'https://commons.wikimedia.org/wiki/File:Wat_Pho%2C_Bangkok.jpg' },
  ])
})
test('commonsFilePage reads upload. and thumb.wikimedia.org URLs (the real API now serves thumb.)', () => {
  const real = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bb/Siam_BTS_Station%2C_view_from_Siam_Paragon.jpg/330px-Siam_BTS_Station%2C_view_from_Siam_Paragon.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail'
  assert.equal(commonsFilePage(real), 'https://commons.wikimedia.org/wiki/File:Siam_BTS_Station%2C_view_from_Siam_Paragon.jpg')
  assert.equal(commonsFilePage('https://upload.wikimedia.org/wikipedia/commons/a/a1/Wat_Pho.jpg'), 'https://commons.wikimedia.org/wiki/File:Wat_Pho.jpg')
  assert.equal(commonsFilePage('https://upload.wikimedia.org/wikipedia/en/a/a1/Logo.png'), null, 'a local file')
  assert.equal(commonsFilePage('https://evil.test/wikipedia/commons/a/a1/X.jpg'), null)
  assert.equal(commonsFilePage('https://wikimedia.org.evil.test/wikipedia/commons/a/a1/X.jpg'), null)
  assert.equal(commonsFilePage('not a url'), null)
})
test('a photo that is not on Commons (a local wiki file) credits the article instead', async () => {
  const local = 'https://upload.wikimedia.org/wikipedia/en/thumb/b/b0/Logo.png/320px-Logo.png'
  mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [{ title: 'Wat Pho' }] } }) : summary({ thumbnail: { source: local } })))
  const d = await fetchPlaceDetails(watPho, { osm: false })
  assert.deepEqual(d.photo, { src: local, alt: '', credit: 'Wikipedia', href: 'https://en.wikipedia.org/wiki/Wat_Pho' })
  assert.equal(d.credits[1].label, 'Photo: Wikipedia')
})
test('the summary link must be on wikipedia.org, else the article URL is built', async () => {
  mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [{ title: 'Wat Pho' }] } }) : summary({ content_urls: { desktop: { page: 'https://evil.test/wiki/Wat_Pho' } } })))
  const d = await fetchPlaceDetails(watPho, { osm: false })
  assert.equal(d.summary.href, 'https://en.wikipedia.org/wiki/Wat_Pho')
})
test('Wikipedia requests send Api-User-Agent', async () => {
  const calls = mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [{ title: 'Wat Pho' }] } }) : summary()))
  await fetchPlaceDetails(watPho, { osm: false })
  const pkg = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../package.json', import.meta.url), 'utf8'))
  for (const c of calls) assert.equal(c.init.headers?.['Api-User-Agent'], `blip-map-style/${pkg.version} (https://github.com/nembal/blip)`, c.url)
})
test("OSM's wikipedia tag wins over a geosearch match, even one already shown", async () => {
  const updates = []
  let releaseOsm
  const calls = mockFetch((url) => {
    if (isOverpass(url)) return new Promise((r) => { releaseOsm = () => r(overpass({ name: 'Siam', wikipedia: 'en:Siam BTS station' })) })
    if (isGeo(url)) return json({ query: { geosearch: [{ title: 'Siam area' }] } })
    if (url.endsWith('/Siam_area')) return summary({ extract: 'Siam area is a shopping area.' })
    if (url.endsWith('/Siam_BTS_station')) return summary({ extract: 'Siam station is a BTS station.' })
    throw new Error(`unexpected ${url}`)
  })
  const p = lookupPlaceDetails({ name: 'Siam', lng: 1, lat: 2 }, {}, undefined, (d) => updates.push(d.summary?.text))
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r))
  assert.deepEqual(updates, ['Siam area is a shopping area.'], 'the geosearch match shows while Overpass is slow')
  releaseOsm()
  const r = await p
  assert.equal(r.details.summary.text, 'Siam station is a BTS station.')
  assert.equal(updates.at(-1), 'Siam station is a BTS station.')
  assert.ok(urls(calls).some(isGeo), 'geosearch runs in parallel')
})
test('when the tag names the same article as geosearch, it is fetched once', async () => {
  const calls = mockFetch((url) => {
    if (isOverpass(url)) return overpass({ name: 'Wat Pho', wikipedia: 'en:Wat Pho' })
    if (isGeo(url)) return json({ query: { geosearch: [{ title: 'Wat Pho' }] } })
    return summary()
  })
  await fetchPlaceDetails(watPho, {})
  assert.equal(urls(calls).filter(isSummary).length, 1)
})
test('a wikipedia tag in another language is followed to the lang wiki through its language links', async () => {
  const calls = mockFetch((url) => {
    if (isOverpass(url)) return overpass({ name: 'Wat Pho', wikipedia: 'th:วัดโพธิ์' })
    if (url.includes('prop=langlinks')) return json({ query: { pages: { 1: { title: 'วัดโพธิ์', langlinks: [{ lang: 'en', '*': 'Wat Pho' }] } } } })
    if (isGeo(url)) return json({ query: { geosearch: [] } })
    if (isSummary(url)) return summary()
    throw new Error(`unexpected ${url}`)
  })
  const d = await fetchPlaceDetails(watPho, {})
  assert.ok(urls(calls).includes(`https://th.wikipedia.org/w/api.php?action=query&prop=langlinks&lllang=en&titles=${encodeURIComponent('วัดโพธิ์')}&format=json&origin=*`))
  assert.ok(urls(calls).includes('https://en.wikipedia.org/api/rest_v1/page/summary/Wat_Pho'))
  assert.ok(d.summary)
})
test('a foreign wikipedia tag without a lang link never gives a foreign summary', async () => {
  const calls = mockFetch((url) => {
    if (isOverpass(url)) return overpass({ name: 'Wat Pho', wikipedia: 'th:วัดโพธิ์' })
    if (url.includes('prop=langlinks')) return json({ query: { pages: { 1: { title: 'วัดโพธิ์' } } } })
    if (isGeo(url)) return json({ query: { geosearch: [] } })
    throw new Error(`unexpected ${url}`)
  })
  assert.equal(await fetchPlaceDetails(watPho, {}), null)
  assert.ok(!urls(calls).some((u) => u.startsWith('https://th.wikipedia.org/api/rest_v1/')))
})
test('a bad language code in the wikipedia tag is ignored', async () => {
  const calls = mockFetch((url) => (isOverpass(url) ? overpass({ name: 'Wat Pho', wikipedia: 'evil.test/x:Wat Pho' }) : isGeo(url) ? json({ query: { geosearch: [] } }) : summary()))
  await fetchPlaceDetails(watPho, {})
  assert.ok(calls.every((c) => !c.url.includes('evil.test')), urls(calls).join('\n'))
})
test('of several elements with the name, the one with the most details wins', async () => {
  mockFetch(() => json({ elements: [
    { type: 'node', tags: { name: 'สยาม', 'name:en': 'Wat Pho' } },
    { type: 'node', tags: { name: 'Wat Pho', opening_hours: '24/7', website: 'https://watpho.com' } },
  ] }))
  const d = await fetchPlaceDetails(watPho, { wikipedia: false })
  assert.equal(d.openingHours, '24/7'); assert.equal(d.website, 'https://watpho.com/')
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
test('a 404 summary is a clean negative; a 503 summary is a failure', async () => {
  mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [{ title: 'Wat Pho' }] } }) : { ok: false, status: 404, json: async () => ({}) }))
  assert.deepEqual(await lookupPlaceDetails(watPho, { osm: false }), { details: null, failed: false, aborted: false, osm: 'off', osmBackoff: false })
  mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [{ title: 'Wat Pho' }] } }) : { ok: false, status: 503, json: async () => ({}) }))
  assert.equal((await lookupPlaceDetails(watPho, { osm: false })).failed, true)
})
test('a thumbnail off wikimedia.org is dropped, the summary kept', async () => {
  mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [{ title: 'Wat Pho' }] } }) : summary({ thumbnail: { source: 'https://evil.test/x.jpg' } })))
  const d = await fetchPlaceDetails(watPho, { osm: false })
  assert.equal(d.photo, undefined); assert.ok(d.summary)
  assert.deepEqual(d.credits.map((c) => c.label), ['Summary: Wikipedia (CC BY-SA)'])
})
test('the lang option picks the wiki', async () => {
  const calls = mockFetch((url) => (isGeo(url) ? json({ query: { geosearch: [] } }) : null))
  await fetchPlaceDetails(watPho, { osm: false, lang: 'de' })
  assert.match(calls[0].url, /^https:\/\/de\.wikipedia\.org\/w\/api\.php\?/)
})

// --- robustness ---
test('one deadline (timeoutMs) covers every request: hanging Overpass and Wikipedia end together', async () => {
  const calls = mockFetch(() => 'hang')
  const t0 = Date.now()
  const r = await lookupPlaceDetails(watPho, { timeoutMs: 150 })
  const took = Date.now() - t0
  assert.equal(r.details, null); assert.equal(r.failed, true); assert.equal(r.osmBackoff, true)
  assert.ok(took >= 140 && took < 230, `took ${took} ms`)
  assert.equal(calls.length, 2, 'Overpass and the geosearch, in parallel')
  assert.ok(calls.every((c) => c.init.signal.aborted))
})
test('a chain of slow requests still ends at the one deadline', async () => {
  const slow = (v) => new Promise((r) => setTimeout(() => r(v), 60))
  mockFetch((url) => {
    if (isOverpass(url)) return slow(overpass({ name: 'Wat Pho', wikipedia: 'th:วัดโพธิ์', opening_hours: '24/7' }))
    if (url.includes('prop=langlinks')) return slow(json({ query: { pages: { 1: { langlinks: [{ '*': 'Wat Pho' }] } } } }))
    if (isGeo(url)) return json({ query: { geosearch: [] } })
    return slow(summary())
  })
  const t0 = Date.now()
  const r = await lookupPlaceDetails(watPho, { timeoutMs: 150 })
  const took = Date.now() - t0
  assert.ok(took < 200, `took ${took} ms (three 60 ms hops would be 180+)`)
  assert.equal(r.details.openingHours, '24/7', 'what arrived in time is kept'); assert.equal(r.details.summary, undefined)
  assert.equal(r.failed, true)
})
test('Wikipedia is rendered even when Overpass never answers', async () => {
  const updates = []
  mockFetch((url) => (isOverpass(url) ? 'hang' : isGeo(url) ? json({ query: { geosearch: [{ title: 'Wat Pho' }] } }) : summary()))
  const t0 = Date.now()
  const r = await lookupPlaceDetails(watPho, { timeoutMs: 120 }, undefined, (d) => updates.push([Date.now() - t0, Boolean(d.summary)]))
  assert.ok(updates.length >= 1 && updates[0][1] && updates[0][0] < 60, JSON.stringify(updates))
  assert.ok(r.details.summary); assert.equal(r.osm, 'failed'); assert.equal(r.osmBackoff, true)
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
  calls = mockFetch((url) => { if (isOverpass(url)) { c2.abort(); return 'hang' } return isGeo(url) ? 'hang' : summary() })
  const r2 = await lookupPlaceDetails(watPho, {}, c2.signal)
  assert.equal(r2.aborted, true); assert.equal(r2.osmBackoff, false, 'a card abort is not an Overpass failure')
  assert.ok(!urls(calls).some(isSummary), 'no summary request after the abort')
})
test('a found place with nothing useful is a clean negative, not a failure', async () => {
  mockFetch((url) => (isOverpass(url) ? overpass({ name: 'Wat Pho' }) : json({ query: { geosearch: [] } })))
  const r = await lookupPlaceDetails(watPho, {})
  assert.deepEqual(r, { details: null, failed: false, aborted: false, osm: 'ok', osmBackoff: false })
})
