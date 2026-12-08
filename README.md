# Blip 6

[![Tests](https://github.com/nembal/blip/actions/workflows/test.yml/badge.svg)](https://github.com/nembal/blip/actions/workflows/test.yml)

**Your city, as an open-world game map. Version six, out the same season as the game you're thinking of.**

Neon highways, flat saturated water, blocky buildings, big outlined labels and pastel mission badges, in a day and a night palette. Drop a waypoint, light up a street, and put a player marker on your real location.

Blip is a [MapLibre](https://maplibre.org) style plus a few small helpers (highlights, a live player marker, tappable badges with dropped pins). It runs on free [OpenFreeMap](https://openfreemap.org) tiles out of the box, needs no API key and no build step, and is MIT licensed.

**[Open the map →](https://nembal.github.io/blip/)** · [Every icon](https://nembal.github.io/blip/demo/?gallery=1) · [See it used: a Bangkok guide with quests](https://www.nembal.com/bangkok) · [Day style JSON](https://nembal.github.io/blip/dist/blip-day.json) · [Night style JSON](https://nembal.github.io/blip/dist/blip-night.json)

[![Twelve seconds of Blip: a player marker walks down a glowing pink Yaowarat Road in Bangkok while the map turns from day to night](docs/images/blip-6.webp)](https://nembal.github.io/blip/demo/?highlights=1&pois=all&c=100.5100,13.7400&z=15.8)

<sub>[Download the clip as MP4](docs/media/blip-6.mp4) (1280×720, 12 s)</sub>

| Day | Night |
|-----|-------|
| ![Blip day style over central Bangkok: teal river, pale roads, yellow expressways, white outlined labels and blue transit badges](docs/images/bangkok-day.webp) | ![Blip night style over the same view: deep blue water, navy land, amber expressways and the same badges](docs/images/bangkok-night.webp) |

## Built with Blip

[![The Bangkok guide: a quest route along Song Wat Road by the river, drawn in Blip](docs/images/built-with-bangkok.jpg)](https://www.nembal.com/bangkok)

**[Bangkok, the map](https://www.nembal.com/bangkok)**: a hand-picked city guide built on Blip. Six walkable quests with routes and tick-off steps, about 130 spots for street food, coffee and bars, outlined neighbourhoods and alerts for road closures, and it works on a phone in the street. Made something with Blip? Open an issue and it can go here.

## Use it

Point any MapLibre map at a Blip style URL:

```js
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

// <div id="map"> needs a size, e.g. style="position: fixed; inset: 0"
const style = 'https://nembal.github.io/blip/dist/blip-day.json' // or blip-night.json
new maplibregl.Map({ container: 'map', style, center: [100.5018, 13.7563], zoom: 13 })
```

That is all: the style brings its own tiles (OpenFreeMap), fonts and icon sprite. The demo's **Use it** panel gives the same code for the view on screen.

<details>
<summary>A complete HTML page, no install</summary>

```html
<!doctype html>
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@6.20.0/dist/maplibre-gl.css">
<div id="map" style="position:fixed; inset:0"></div>
<script type="module">
  import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.20.0/dist/maplibre-gl.mjs'
  new maplibregl.Map({
    container: 'map',
    style: 'https://nembal.github.io/blip/dist/blip-night.json',
    center: [19.0465, 47.4979],
    zoom: 14,
  })
</script>
```

</details>

### As a package

Use the package for `createStyle` (palettes, POI modes, 3D buildings, other tiles) and the helpers below. Blip is not on npm yet, and an npm release is coming. Until then, install it from GitHub, pinned to a tag:

```sh
npm install github:nembal/blip#v6.0.3 maplibre-gl
```

```js
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { createStyle } from 'blip-map-style'
const map = new maplibregl.Map({ container: 'map', style: createStyle({ palette: 'night', pois: 'all' }) })
```

The root exports `createStyle`, `palettes`, `PALETTE_KEYS` and `OPTIONAL_PALETTE_KEYS`. The helpers are separate entry points:

| Import | For |
|--------|-----|
| `blip-map-style/overlays` | [Highlights](#highlights) |
| `blip-map-style/sketch` | [Hand-drawn outlines](#hand-drawn-outlines) |
| `blip-map-style/player-marker` and `.css` | [Player marker](#player-marker) |
| `blip-map-style/interact` and `.css` | [Tap and pins](#tap-and-pins) |
| `blip-map-style/details` | [Card details](#card-details) |
| `blip-map-style/dist/*` | the built styles, sprites, fonts and icons |

MapLibre GL JS 5 or newer is an optional peer dependency; Blip never imports it at runtime. TypeScript declarations ship with every module. `createStyle()` returns a MapLibre `StyleSpecification`, so it goes straight into `new Map({ style })` and `setStyle()`.

## `createStyle(options)`

Builds a MapLibre style object (version 8). The two hosted JSON files are `createStyle({ palette: 'day' })` and `createStyle({ palette: 'night' })` with every other option at its default.

| Option | Type | Default | What it does |
|--------|------|---------|--------------|
| `palette` | `'day'` \| `'night'` \| palette object | `'day'` | The colours. A palette object must have every key in `PALETTE_KEYS`; see below. |
| `base` | string (URL) | `'https://nembal.github.io/blip/dist/'` | Where the fonts and sprite live: the style uses `${base}fonts/{fontstack}/{range}.pbf` and `${base}sprites/blip`. A missing trailing slash is added. MapLibre only accepts absolute sprite URLs, so a relative `base` such as `'/maps/blip/'` is resolved against the page (`location.href`); without a page (server-side rendering, Node) a relative `base` throws, so pass an absolute URL there. |
| `tiles` | string (URL) | `'https://tiles.openfreemap.org/planet'` | TileJSON URL of a vector source in the [OpenMapTiles](https://openmaptiles.org/schema/) schema. |
| `attribution` | string (HTML) | OpenFreeMap credit for the default `tiles`; none for custom `tiles` | Attribution on the tile source. With the default tiles it is the OpenFreeMap / OpenMapTiles / OpenStreetMap credit. With custom `tiles` and no `attribution`, Blip sets none, so MapLibre shows the attribution from your provider's TileJSON. A string is used as given. |
| `pois` | `'none'` \| `'transit'` \| `'all'` | `'transit'` | Badge icons from the tiles' `poi` layer. `transit` draws stations, ferry piers and airports; `all` adds food, drink, sights, shops, stays, nature and services. |
| `buildings3d` | boolean | `false` | Extrude buildings by their height. Tilt the map (`pitch`) to see it. |

The style's `metadata` records `blip:palette` (`'day'`, `'night'` or `'custom'`), `blip:base` (the resolved `base`) and `blip:theme`: `'day'` or `'night'`. The built-in palettes give their own name. For a custom palette it is `'night'` when the WCAG relative luminance of its `land` colour is under 0.2 (alpha ignored; `#161a3d` is about 0.011, `#c6cfd3` about 0.61), else `'day'`. `land` is read as hex (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`), `rgb()`/`rgba()` or `hsl()`/`hsla()`; a CSS colour name is not parsed and counts as `'day'`. The tap cards read `blip:theme` to match the map.

Unknown palette names, missing palette keys, unknown `pois` values, a non-string `base` and a relative `base` with no page to resolve it against all throw, so mistakes fail loudly.

## Custom palette

A palette is a flat object of colours. Start from one of the built-in ones and change what you like:

```js
import { createStyle, palettes, PALETTE_KEYS } from 'blip-map-style'

const dusk = { ...palettes.night, water: '#5b3f9c', roadMotorway: '#ff8a5c', transit: '#7dffb3' }
// Keys in OPTIONAL_PALETTE_KEYS (transitTunnel, the underground metro) may be left out.
const style = createStyle({ palette: dusk })

console.log(PALETTE_KEYS) // land, residential, commercial, ..., waterLabel, waterLabelHalo
```

Every palette has the same keys, and day and night differ only by palette, so a custom one gets every layer. See [`src/palettes.mjs`](src/palettes.mjs) for what each key colours.

## Icons

126 badge icons in 11 families, each family with its own pastel colour. **[Browse them all](https://nembal.github.io/blip/demo/?gallery=1)**.

| Family | Icons | Examples |
|--------|------:|----------|
| food | 12 | restaurant, street-food, noodles, burger, seafood |
| drink | 10 | bar, cocktail, beer, rooftop, karaoke |
| coffee | 8 | coffee, roastery, bakery, tea, brunch |
| sight | 14 | temple, stupa, landmark, museum, viewpoint, palace |
| shop | 12 | shop, mall, market, night-market, bookshop |
| transit | 15 | metro, train, bus, ferry, airport |
| stay | 7 | hotel, hostel, guesthouse, apartment, resort |
| nature | 12 | park, beach, forest, mountain, lake |
| service | 18 | atm, pharmacy, hospital, toilet, wifi |
| quest | 10 | quest, quest-done, treasure, collectible, secret |
| alert | 8 | warning, danger, closed, roadworks, flood |

![Blip with all POI badges, a glowing highlighted street and the live player marker, over Bangkok's Chinatown](docs/images/badges-highlights-player.webp)

Use them three ways:

- **In the style.** The sprite is already wired in, so any symbol layer can use `'icon-image': 'coffee'`. That is how `pois` draws them.
- **As files.** Each badge is a standalone SVG: `https://nembal.github.io/blip/dist/icons/coffee.svg`, handy for DOM markers and legends. `dist/icons/index.json` lists every `{ name, family }`.
- **As a sprite.** `dist/sprites/blip.png` / `blip.json` and the `@2x` pair, if you build your own style.

To add one, see [Adding an icon](#adding-an-icon).

## Highlights

Glowing streets and tinted areas from your own GeoJSON. Added before `firstLabelLayerId`, as below, they sit under every label and badge.

```js
import { highlightLayers, firstLabelLayerId, HIGHLIGHT_COLORS } from 'blip-map-style/overlays'

map.on('style.load', () => {
  // promoteId: hover and selected feature-state find each feature by properties.id
  map.addSource('hl', { type: 'geojson', data: 'my-highlights.geojson', promoteId: 'id' })
  for (const layer of highlightLayers('hl')) map.addLayer(layer, firstLabelLayerId(map.getStyle()))
})
```

Each feature's `properties`:

| Property | Values |
|----------|--------|
| `kind` | `'street'` (a line: glow plus a bright core) or `'area'` (a polygon: tint plus an edge, dashed in the `'clean'` style) |
| `color` | `'pink'` (default), `'gold'`, `'mint'`, `'sky'` or `'violet'` (`HIGHLIGHT_COLORS`) |
| `title` | optional label, along the street or at the centre of the area (an empty string draws none); also the hover tag and card title |
| `id` | a unique id, for the hover and selected glow (with `promoteId: 'id'`) |
| `note` | optional text for the card [`enableInteraction`](#tap-and-pins) opens, shown as a paragraph |
| `icon` | optional Blip icon name for the card's badge, e.g. `'stupa'` on a temple (lowercase letters, digits and `-` only) |

`highlightLayers(sourceId, { idPrefix, style, traceSource })` returns seven layers with ids `<idPrefix>-area-fill`, `-area-glow`, `-area-edge`, `-street-glow`, `-street-core`, `-label` and `-area-label` (`idPrefix` defaults to the source id). `style` is `'clean'` (the default: a dashed area edge) or `'sketch'` (see [Hand-drawn outlines](#hand-drawn-outlines), two more layers). Area titles are drawn in the feature's colour on a dark ink halo, so they read on their own tint, day and night; street titles stay white on a colour halo. Add them on `style.load` so they come back after a full `setStyle`. [`demo/sample-highlights.geojson`](demo/sample-highlights.geojson) is a small example, shown by `demo/?highlights=1`.

**Switching options without a reload.** To change palette, POIs or 3D on a live map, pass `keepOverlays` from `blip-map-style/overlays` as the `transformStyle`:

```js
import { keepOverlays } from 'blip-map-style/overlays'
map.setStyle(createStyle({ palette: 'night', pois: 'all' }), { transformStyle: keepOverlays })
```

MapLibre then diffs the two styles and touches only the layers that changed: the loaded tiles, sprite and glyphs stay, so the switch is immediate and makes no requests, and your own sources and layers come along. "Yours" means every source the next style does not define, every layer drawn from one of them, and every layer without a source (a `background` tint, say); each goes back before the Blip layer that followed it, so highlights stay under the labels. A layer you added on Blip's own `openmaptiles` source counts as part of the style and is not carried. A kept layer whose id the next style also uses is skipped (the next style wins), so the result always validates. MapLibre 6 fires `style.load` after a diffed `setStyle` too, so a `style.load` handler that adds missing layers keeps working. The demo switches Day/Night, badges and 3D this way.

**Hover and selected glow.** A highlight lights up while its feature-state has `hover` or `selected` set. An area's tint goes from 0.22 to 0.42 opacity, its edge from 3 to 5 px, and a soft glow appears around it (the `-area-glow` layer, invisible otherwise). A street's glow doubles in strength and its core widens a little. [`enableInteraction`](#tap-and-pins) sets both states for you when the highlight layers are in its `layers`: hover under the mouse, selected while the card is open. You can also call `map.setFeatureState` yourself. Either way the source needs feature ids: `promoteId: 'id'` (features carry `properties.id`) or `generateId: true`. Without ids nothing breaks, there is just no glow. The state keys `hover` and `selected` belong to Blip on these sources. MapLibre does not animate feature-state, so the glow switches on at once.

### Hand-drawn outlines

For a sketched, hand-inked look, run the GeoJSON through `sketch()` and use the `'sketch'` style:

```js
import { sketch } from 'blip-map-style/sketch'
import { highlightLayers, firstLabelLayerId } from 'blip-map-style/overlays'

const raw = await (await fetch('my-highlights.geojson')).json()
const data = sketch(raw), retraced = sketch(raw, { pass: 2 }) // optional: a second hand for the trace
map.on('style.load', () => {
  map.addSource('hl', { type: 'geojson', data, promoteId: 'id' })
  map.addSource('hl-pass2', { type: 'geojson', data: retraced })
  for (const layer of highlightLayers('hl', { style: 'sketch', traceSource: 'hl-pass2' })) map.addLayer(layer, firstLabelLayerId(map.getStyle()))
})
```

`sketch(geojson, options)` takes a Feature, a FeatureCollection or a bare Geometry and returns the same shape. Each line and outer polygon ring is densified, pushed sideways by a smooth, slow wobble (a few overlapping waves a few hundred metres long, not noise) and rounded with two rounds of Chaikin smoothing, so outlines look drawn with a confident pen. Rings stay closed, line ends stay put (the wobble fades out towards them), ids and properties are kept, polygon holes and other geometry (points) pass through unchanged, `bbox` members are dropped (they would be stale), and coordinates are rounded to 6 decimals. Longitudes are unwrapped first, so a shape across the antimeridian stays a small shape, and a path gets at most 5000 points before smoothing (the spacing grows to fit). It never changes its input.

| Option | Default | What it does |
|--------|---------|--------------|
| `amplitude` | `16` | Largest sideways wobble, in metres. On a ring it is capped at 15 % of the ring's shortest bounding-box side and at a quarter of its mean width (2 × area / perimeter, which does not change with rotation), so a small shrine or a thin diagonal strip stays a tidy, unbroken shape. |
| `spacing` | `25` | Metres between points before the wobble. |
| `smoothing` | `2` | Rounds of Chaikin corner cutting (0 to 6); each roughly doubles the points. |
| `seed` | the feature's `id`, else `properties.id`, else `properties.title` | Seeds the wobble. |
| `pass` | `1` | `2` (or more) retraces the same line a few metres off, as a second hand would: feed it to the trace layers with `traceSource`. |

**Deterministic.** The same data and seed always draw the same line, so nothing flickers between renders and screenshots stay stable; give two features the same seed and they wobble alike. Run it once, when the data loads, not on every style change. Distances use a local flat-earth approximation, which is fine at city scale.

`style: 'sketch'` draws the area edge as a solid inked line with a second, thinner, translucent stroke 3 px beside it, as if traced twice, and gives the street core a pale second pass 1.5 px off centre. It adds two layers, `<idPrefix>-area-trace` (after `-area-edge`) and `-street-trace` (after `-street-core`): nine in all. They read from `traceSource` (default: the main source); point it at a `sketch(data, { pass: 2 })` source, as above and in the demo, and the second stroke wanders a little on its own, like real ink. The style changes only strokes; the wobble comes from `sketch()`, and either works without the other.

## Player marker

A live "you are here" arrow: a bold white arrow on a pulsing ring that turns with the phone's compass, plus an accuracy circle on the map. Without a compass it shows a dot.

```js
import * as maplibregl from 'maplibre-gl'
import { createPlayerMarker } from 'blip-map-style/player-marker'
import 'blip-map-style/player-marker.css' // or a <link> to src/player-marker.css

const player = createPlayerMarker(maplibregl, map, {
  follow: true, // keep the map centred until the user drags it
  onError: (reason) => console.warn(reason), // 'insecure' | 'unavailable' | 'denied'
  onUpdate: ({ lng, lat, accuracy, heading }) => {},
})
locateButton.addEventListener('click', async () => {
  if (await player.start()) player.recenter() // start() must run inside a tap
})
```

- `start()` resolves `true` once location is on, and `false` if it fails or `stop()` runs first. Call it from a user tap: iOS only grants compass access inside a gesture. While location is on, calling it again returns the same answer. After any failure or `stop()`, calling it again tries afresh, so a "Try again" button can call `start()` on the same marker.
- Geolocation needs HTTPS (or `localhost`); on plain HTTP `start()` resolves `false` with `'insecure'`.
- `stop()` removes the marker, the accuracy circle and every listener, and resolves a pending `start()` with `false`. A failure before the first fix, or a `'denied'` error at any time, does the same cleanup by itself. After the first fix, a timeout or a lost signal is reported as `'unavailable'` and the marker stays while the browser keeps trying.
- `recenter()` turns `follow` back on, `getPosition()` returns the last `{ lng, lat, accuracy, heading }` or `null`.
- Restyle it with CSS custom properties, set on `:root`, the map container or any other ancestor: `--blip-player-fill`, `--blip-player-ink`, `--blip-player-accent`.
- **A locate button.** `.blip-locate` is a round 48 px icon button. Add `.blip-locate--pill` for a pill with an icon and a text label, at least 48 px tall, which says what it does (the demo uses it):

  ```html
  <button class="blip-locate blip-locate--pill"><svg>…</svg><span>Locate me</span></button>
  ```

  The demo changes the label with the state: "Locate me" (off), "Locating…" (waiting for the first fix), "Following" and "Recenter" (after a drag), and shows a small toast for each `onError` reason (`denied`, `insecure`, `unavailable`). See [`demo/index.html`](demo/index.html).

## Tap and pins

Makes the map feel alive: hover a badge to see its name, click or tap it for a game-style card (name, category, "Open in" Apple Maps, Google Maps or OpenStreetMap, and optionally a photo, summary and opening hours), and drop pins with a right-click or, on touch, a long-press. Optional, and nothing changes until you call it.

```js
import * as maplibregl from 'maplibre-gl'
import { enableInteraction } from 'blip-map-style/interact'
import 'blip-map-style/interact.css' // or a <link> to src/interact.css

const ui = enableInteraction(maplibregl, map, {
  links: ['apple', 'google', 'osm'], // the default
  details: true, // opt in: photo, summary, hours, website from OpenStreetMap and Wikipedia
  onSelect: ({ name, category, lng, lat }) => {},
  onPin: (pin) => console.log(pin.lng, pin.lat), // pin.remove() takes it away
})
ui.dropPin({ lng: 100.5347, lat: 13.7455 }) // returns { lng, lat, remove() }, or null after destroy()
ui.clearPins(); ui.close(); ui.destroy()
```

| Option | Type | Default | What it does |
|--------|------|---------|--------------|
| `layers` | readonly string[] | `['poi-transit', 'poi-general']` | Layer ids that get a pointer and a card. Missing layers are fine (e.g. `pois: 'none'`): they never fire. Add highlight layers such as `'hl-street-core'` and `'hl-area-fill'` to make highlights tappable; their cards show the feature's `title`, its `note` and its `icon` badge, and they [glow](#highlights) while hovered or while their card is open. The first listed layer wins when one tap hits two. |
| `hoverNames` | boolean | `true` | With a mouse or pen (`(hover: hover) and (pointer: fine)`), hovering a named feature shows its name in a small tag above it; clicking swaps the tag for the card. Never on touch, where a tap opens the card straight away. The pointer cursor appears only over features with a name. |
| `pins` | boolean | `true` | Right-click (desktop) and long-press (touch) drop a pin and open its card: coordinates, the "Open in" row and "Remove pin". This works anywhere, on a badge too: a right-click or long-press on a badge drops a pin there rather than opening the badge's card. Tap a pin to reopen its card. Pins live in memory only; `dropPin()` adds one without opening a card. |
| `links` | array of `'apple'` \| `'google'` \| `'osm'` \| `{ label, href }` | `['apple', 'google', 'osm']` | The card's "Open in" row, in this order. `href` is `({ name?, lng, lat }) => string` (`name` is absent for pins); a link whose URL is not http(s), or whose `href` throws, is left out. `[]` shows no row. An unknown name throws when you call `enableInteraction`. |
| `details` | `false` \| `true` \| options \| `(info, signal) => Promise<Details \| null>` | `false` | Fills a badge's card with a photo, a short summary, opening hours, cuisine, phone and website, fetched when the card opens. See [Card details](#card-details). Off by default: no third-party requests unless you opt in. |
| `linkFor` | `({ name?, lng, lat }) => string` | none | **Deprecated** since 0.4.0: use `links`. When given, it replaces the Google Maps link's URL (with a one-time console warning if `links` has no `'google'`). |
| `onSelect` | `(info) => void` | none | Called when a card opens, with `{ name, category, icon, lng, lat, layer, properties }`. |
| `onPin` | `(pin) => void` | none | Called with each new pin, `{ lng, lat, remove() }`. |
| `autoClose` | boolean | `true` | Closes the card by itself once its place is gone from view: moved off screen after a pan or zoom, or, for a badge, no longer drawn because the map zoomed out past its layer's `minzoom` (or the layer was hidden or removed by a style change). Pin cards close only off screen; highlight cards when their anchor leaves the screen. |
| `cardPadding` | `{ top, right, bottom, left }` (px) | 12 on each side | How far cards keep from the map edges: near an edge the card flips to the other side of its point, and if it would still poke into the margin the map pans a little to make room. Pass your controls' size so cards never sit under them, e.g. `{ top: 64, right: 76, bottom: 160 }`. |
| `iconBase` | string (URL) | the style's `metadata['blip:base']` + `icons/` | Where the card's badge SVG comes from. `createStyle` records its resolved `base`, so this works without setup; for a style without it the card has no badge image. |

- **Links.** The row shows equal buttons, at least 44 px tall, wrapping to a second row on a narrow card. Blip is an OpenStreetMap kit, so no single company's app is the default. The builders are exported as `linkBuilders` (`{ apple, google, osm }`) for reuse. Coordinates are wrapped to [-180, 180) and rounded to 6 decimals; names are URI-encoded, so `&`, spaces and Thai are safe. Links open in a new tab with `rel="noopener"`.

  | Name | Label | URL |
  |------|-------|-----|
  | `apple` | Apple Maps | `https://maps.apple.com/?ll=<lat>,<lng>&q=<name>` (`Dropped pin` for a pin) |
  | `google` | Google Maps | with a name `https://www.google.com/maps/search/<name>/@<lat>,<lng>,17z`, without `https://www.google.com/maps/search/?api=1&query=<lat>,<lng>` |
  | `osm` | OpenStreetMap | `https://www.openstreetmap.org/?mlat=<lat>&mlon=<lng>#map=18/<lat>/<lng>` |
  | `{ label, href }` | your label | whatever `href(info)` returns |
- **Hover and selected state.** For a feature of a GeoJSON source that has an id (`promoteId` or `generateId`), the module sets feature-state `hover: true` while the mouse is over it (named or not) and `selected: true` while its card is open, and clears them on mouse leave, on close, when another card opens and on `destroy()`. `highlightLayers` draws both as a glow. Features without an id and vector-tile POIs are left alone, and a source removed by `setStyle` or `removeSource` is skipped without an error event; when the source comes back, the feature lights up again. It uses the state keys `hover` and `selected` only.
- **Names** come from `name:en`, then `name:latin`, then `title`; a feature with none of them opens no card. The category is the POI subclass or class (`subway` → "Subway", `place_of_worship` → "Place of worship").
- **Security.** Names come from OpenStreetMap, so they are untrusted. Every card is built with DOM calls and `textContent`, never HTML strings (MapLibre's `Popup.setHTML` does not sanitize).
- **Long-press needs maplibre-gl 6.11 or newer**, which fires `contextmenu` for a touch long-press; on older versions only right-click drops pins. Browsers may send a click when the finger lifts after a long-press. Blip stops that one click (armed by the long-press, released by the lift, and only for a click on the map canvas right after it), so it neither opens the badge under the new pin nor closes the pin's card. However long the finger is held, a lift that sends no click, a new touch, and clicks on the card, the zoom buttons or with a mouse are left alone. It listens for `touch*`, `pointer*` and `click` in the capture phase on the map container, and `destroy()` removes them.
- **Cards** are at most 300 px wide. Title words move to the next line whole, with no automatic hyphens. When a single word is wider than the title column (measured once the card is laid out: a romanised temple name, a German compound), the title is set a size smaller (`blip-card__title--long`); only a word still wider than that breaks.
- **Night.** On a style whose `metadata['blip:theme']` is `'night'` (see [`createStyle`](#createstyleoptions)), cards and hover tags get the class `blip-card--night`, which gives them a light lavender frame so the dark card stands off the dark map. It follows `setStyle` while a card is open.
- Escape closes the card (unless the key was already handled, or typed in a text field outside the map) and focus goes back to the map, and only one card is open at a time. The handlers belong to the map, not the style, so they keep working after `setStyle`. `destroy()` removes every handler, the card and the pins, and restores the cursor.
- Restyle with CSS custom properties on `:root` or any ancestor: `--blip-card-bg`, `--blip-card-title`, `--blip-card-text`, `--blip-card-ink`, `--blip-card-accent`, `--blip-card-button`, `--blip-card-pin`, `--blip-card-font`, and `--blip-card-night-edge` (the frame on a night style). The hover tag is `.blip-tag`, the pin `.blip-pin`. Buttons are at least 44 px tall, and the open animation is off under `prefers-reduced-motion`.

### Card details

With `details` on, tapping a badge opens its card at once with a "Loading details…" line, then fills it in place as answers arrive (the Wikipedia part usually first, the OpenStreetMap rows when Overpass answers): a photo on top, a summary of up to four lines, and small rows for hours (the raw OSM `opening_hours` value), cuisine, phone (a `tel:` link) and website (shown as its host name). The outcome is always shown: if nothing is found the loading line becomes "No more details found for this place.", and if the lookup failed (network error, timeout, an overloaded Overpass) it says "Couldn't load details right now." The loading line pulses gently (not under `prefers-reduced-motion`). Cards for pins and for highlights never fetch.

```js
enableInteraction(maplibregl, map, { details: true })
enableInteraction(maplibregl, map, { details: { wikipedia: false, timeoutMs: 4000 } })
enableInteraction(maplibregl, map, { details: async ({ name, lng, lat }, signal) => myApi(name, { signal }) }) // same renderer
```

| Option | Default | What it does |
|--------|---------|--------------|
| `osm` | `true` | Look the badge up in OpenStreetMap through the [Overpass API](https://overpass-api.de): the element named like the badge (`name`, `name:en` or `name:latin`, compared without case, punctuation or spaces) within 40 m. Gives hours, website, cuisine, phone and its `wikipedia` tag. |
| `wikipedia` | `true` | A summary and photo from Wikipedia: a [geosearch](https://www.mediawiki.org/wiki/Extension:GeoData) within 150 m for an article titled like the badge, or containing its name (names of 4 or more characters, so "Siam" finds "Siam BTS station"), run in parallel with Overpass; when Overpass's `wikipedia` tag arrives in time it wins (followed through its language links when it is in another language), and may replace a geosearch match already shown. Disambiguation pages are skipped. Requests carry `Api-User-Agent: blip-map-style/<version>`. |
| `lang` | `'en'` | Wikipedia language. |
| `overpassUrl` | `'https://overpass-api.de/api/interpreter'` | Another Overpass instance, e.g. your own. The public one is shared and often busy. |
| `timeoutMs` | `6000` | One deadline for the whole lookup, every request included; what arrived by then is shown. Overpass is asked to give up server-side within `min(5, timeoutMs / 1000)` s. A non-positive or non-numeric value, or a non-http(s) `overpassUrl`, throws when you call `enableInteraction`. |

- **Privacy.** With `details` on, tapping a badge sends its name and coordinates to the Overpass API and to Wikipedia (and the photo loads from Wikimedia). Nothing is sent until a badge is tapped, and nothing at all with `details: false`, the default.
- **Attribution.** The card ends with a credit line for each source it shows: "Summary: Wikipedia (CC BY-SA)" linking to the article; "Photo: Wikimedia Commons" linking to the image's Commons file page, where its own licence and author are stated (Wikipedia's CC BY-SA covers the text only; a wiki's local image says "Photo: Wikipedia" and links the article); and "Details: © OpenStreetMap contributors" linking to the [OSM copyright page](https://www.openstreetmap.org/copyright). Keep them. A custom `details` function shows only the `credits: [{ label, href }]` it returns.
- **Safety.** All of it is third-party text, set with `textContent`. Links are kept only when they parse as `http:` or `https:` (a website without a scheme gets `https://`). Photos are kept only from `https:` hosts under `wikimedia.org`. The `tel:` link keeps only `+` and digits. The same checks apply to what a custom function returns.
- **Failures.** Closing the card, or opening another, aborts its requests, and nothing is written into a closed card. Errors and timeouts show "Couldn't load details right now."; malformed answers count as nothing found. Results are cached per place; a lookup where anything failed or timed out is not cached and is retried the next time.
- **Overpass backoff.** The public Overpass API is often overloaded. After a failure (network error, timeout, HTTP 429 or 5xx, or a runtime-error `remark`), cards skip OpenStreetMap for 60 s, doubling with each further failure up to 15 minutes. A success resets it. Wikipedia is still asked meanwhile.
- **`fetchPlaceDetails(info, options, signal)`** from `blip-map-style/details` is the built-in fetcher on its own: it resolves `{ photo?, summary?, openingHours?, website?, cuisine?, phone? }` or `null`, and never rejects for network trouble. The module also exports its helpers (`namesMatch`, `safeHttpUrl`, `safePhotoUrl`, `telHref`, `trimSummary`).

## Self-hosting

The hosted URLs follow the `main` branch. For a fixed version, or to serve everything yourself:

- **Pin a version** with a CDN copy of a tag: `createStyle({ base: 'https://cdn.jsdelivr.net/gh/nembal/blip@v6.0.3/dist/' })`.
- **Serve it yourself:** copy `dist/` (at least `fonts/` and `sprites/`) to your server and pass its URL as `base`, e.g. `createStyle({ base: 'https://example.com/maps/blip/' })`. In the browser a path such as `createStyle({ base: '/maps/blip/' })` also works: Blip resolves it against the page, because MapLibre rejects relative sprite URLs. When the style is built on the server (SSR), pass the absolute URL. `dist/` holds the two styles, `fonts/` (glyph PBFs plus the Nunito licence `OFL.txt`), `sprites/` and `icons/` (with `LICENSE.txt`, the Phosphor MIT notice). Copy the licence files along with the glyphs and icons.
- **Use a static style file:** take `dist/blip-day.json` and change its `glyphs` and `sprite` URLs to your copy.
- **Other tiles:** pass `tiles` with any TileJSON URL in the OpenMapTiles schema (MapTiler, your own Planetiler build, ...). Blip then drops its OpenFreeMap credit and MapLibre shows the attribution from your provider's TileJSON; if the TileJSON has none, or you need different wording, pass it as `attribution`. Keep the attribution your provider requires.

## What is deliberately missing (and known limits)

- **No water depth or shoreline band.** The tiles carry no depth, so water is one flat colour.
- **Labels are Latin only.** Labels use `name:en`, then `name:latin`; a place with only a non-Latin name gets no label, because the label font (Nunito) has no Thai, CJK or Arabic glyphs and a local-script fallback would draw empty boxes.
- **POIs without an English or Latin name are hidden**, for the same reason.
- **Metro and skytrain lines appear from zoom 14.** The OpenMapTiles tiles leave most of them out below that.
- **The default tile host is free, with no SLA.** OpenFreeMap is a generous public service; for anything critical, host tiles yourself or use a provider with a contract (the `tiles` option).
- **No sea or road shields, no house numbers, no hillshading.** The look is a calm game map, not a navigation map.

## Versions

**6.0.0** is Blip's sixth release, after 0.1 to 0.5, and the first one called stable. The API is the same as 0.5.0, so upgrading is just the version bump. From here on, a breaking change bumps the major number.

**6.0.1** fixes two bugs: a player marker restarted after `stop()` no longer keeps the old compass heading, and `createStyle` throws a clear error when `tiles` is not a string. It also tidies the docs and the package metadata.

**6.0.2** reworks the player marker's lifecycle. Each `start()` is now its own session, and every way a session ends (`stop()`, a failure, a denial) goes through one cleanup. A marker that failed for any reason can be started again, `stop()` during the iOS compass prompt resolves `start()` at once, and late answers from an old location watch are ignored. The demo has a favicon. Tags and notes are on the [releases page](https://github.com/nembal/blip/releases).

**6.0.3** is a usability pass on the cards and the demo, from first-time testers. Cards close by themselves when their place leaves the screen or its badge is no longer drawn (`autoClose`, on by default), are 300 px wide with whole-word titles, get a light frame on night styles (`blip:theme` metadata, `blip-card--night`), and always say how a details lookup ended. A touch long-press on a badge drops a pin without the lift's click opening the badge or closing the pin card. A diffed `setStyle` no longer leaves a highlight's selected glow on. New: `keepOverlays` (switch options through MapLibre's style diff and keep your layers). Badge captions are larger (12 px at z16, 14 px at z18, with a stronger halo) and general POI names show from z16. The demo says what Blip is and has a **Use it** panel (style URL, the current view as code, the install line, links), touch-aware hints, a city picker that shows where you are, a loading screen for the first load and for fast travel instead of an empty map, all badges by default, and a clearer message when location is blocked.

## Contributing

```sh
npm ci
npm test              # node --test --test-concurrency=1 "test/*.test.mjs"
npm run build         # dist/blip-*.json, dist/icons/*, dist/sprites/*
npm run validate      # checks both styles against the MapLibre style spec
npm run demo          # serves the repo on http://localhost:4173 -> open /demo/
npm run shots         # 40-frame screenshot matrix of the hosted styles (transit badges; needs agent-browser and the demo server) -> shots/index.html
```

- `dist/` is committed so the package works from Git and from GitHub Pages without a build. After changing `src/`, `icons/` or the palettes, run `npm run build` and commit `dist/`. A test fails if the committed `dist/` differs from a fresh build (`sharp` is pinned so the sprite PNGs rebuild byte-identically).
- Every colour lives in [`src/palettes.mjs`](src/palettes.mjs) or [`icons/families.mjs`](icons/families.mjs); keep hex values out of the layer code.
- **Rebuilding the glyphs** is only needed when the font changes, and is not part of `npm run build`. Install the tool with `cargo install build_pbf_glyphs`, put the TTFs in `fonts/`, then run `scripts/build-glyphs.sh`. The Black, Bold and Bold Italic TTFs were instanced from the Nunito variable font with [fonttools](https://github.com/fonttools/fonttools) (`fonttools varLib.instancer`).
- `scripts/media/clip.html` and `scripts/media/og.html` draw the README clip and the link-preview card (`docs/images/og.jpg`). Serve the repo and open them in a 1280×720 or 1200×630 window. For the clip, take one screenshot per frame: `await window.__frame(ms)` draws the moment `ms` (0 to 12000) and resolves once both maps have rendered it, so the frames encode into a video with no dropped frames. `window.__go()` plays the same run live for a preview.
- The demo query string opens any view, e.g. `demo/?style=night&c=139.7671,35.6812&z=15&pois=all&3d=1&highlights=1`; `pitch=<degrees>` sets the tilt with `3d=1` (default 55), `pois` defaults to `all` in the demo, `ui=0` hides the controls and the loading screen, `gallery=1` opens the badge legend, `overpass=<url>` uses another Overpass instance for card details.

### Adding an icon

Add a line to [`icons/manifest.json`](icons/manifest.json), naming a family and a [Phosphor](https://phosphoricons.com) glyph (its base name; Blip uses the fill weight), then run `npm run build` and commit `dist/`:

```json
"ramen": { "family": "food", "glyph": "bowl-steam" }
```

**A glyph Phosphor does not have** (the `stupa` is one): draw it as an SVG in [`icons/glyphs/`](icons/glyphs/) and point the entry at it with `"svg"` instead of `"glyph"`. Draw it on Phosphor's 256 × 256 grid (`viewBox="0 0 256 256"`), as solid filled shapes in `currentColor` with no strokes, styles, scripts or links, at the weight of Phosphor's fill set, so the badge treats it like any other glyph. A test checks each one. Custom glyphs are MIT, like the code.

```json
"stupa": { "family": "sight", "svg": "glyphs/stupa.svg" }
```

A new family needs one more line in [`icons/families.mjs`](icons/families.mjs) with its fill colour. To show a new POI class on the map, map the OpenMapTiles class to the icon name in [`src/poi-icons.mjs`](src/poi-icons.mjs).

## Credits and licences

- **Blip** code, styles and palettes: [MIT](LICENSE), © 2026 Balazs Nemethi. The badge frame artwork is Blip's own, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- **Icon glyphs:** [Phosphor Icons](https://phosphoricons.com), MIT. The custom glyphs in `icons/glyphs/` (the `stupa`) are Blip's own, MIT.
- **Label font:** [Nunito](https://github.com/googlefonts/nunito), SIL Open Font License 1.1.
- **Map data:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL 1.0. **Tile schema:** © [OpenMapTiles](https://www.openmaptiles.org/), CC-BY 4.0. **Default tiles:** [OpenFreeMap](https://openfreemap.org).
- **Renderer:** [MapLibre GL JS](https://maplibre.org), BSD-3-Clause (a peer dependency, not bundled).
- **Card details** (opt-in, fetched at runtime): OpenStreetMap via Overpass, ODbL 1.0; Wikipedia text, CC BY-SA 4.0; Wikimedia Commons images, each under its own licence.

Styles built with the default tiles carry the attribution `OpenFreeMap © OpenMapTiles Data from OpenStreetMap`. Keep MapLibre's attribution control visible. Full notices are in [NOTICE.md](NOTICE.md).
