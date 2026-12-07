# Third-party notices

Blip's own code, styles and palettes are released under the MIT License (see
`LICENSE`). The badge frame artwork (the rounded, outlined tile behind every
icon) is Blip's own and is dedicated to the public domain under CC0 1.0
(https://creativecommons.org/publicdomain/zero/1.0/). The hand-made icon glyphs
in `icons/glyphs/` (today: `stupa`) are Blip's original work, under the same
MIT License as the code.

Everything below is third-party work that Blip ships or depends on, each with
its own licence.

| Part | Where | Source | Licence |
|------|-------|--------|---------|
| Icon glyphs | `dist/icons/`, `dist/sprites/` | Phosphor Icons (all but the custom ones) | MIT |
| Custom icon glyphs (`stupa`) | `icons/glyphs/`, inside `dist/icons/`, `dist/sprites/` | Blip (original work) | MIT |
| Label font | `dist/fonts/`, `fonts/` | Nunito | SIL OFL 1.1 |
| Map data (not shipped) | vector tiles at runtime | OpenStreetMap contributors | ODbL 1.0 |
| Tile schema (not shipped) | layer and field names the style reads | OpenMapTiles | CC-BY 4.0 |
| Default tile host (not shipped) | `tiles.openfreemap.org` | OpenFreeMap | free service, see openfreemap.org |
| Renderer (not shipped) | peer dependency, demo loads it from a CDN | MapLibre GL JS | BSD-3-Clause |
| Card details (not shipped) | fetched at runtime when `details` is on | OpenStreetMap via the Overpass API | ODbL 1.0 |
| Card summaries (not shipped) | fetched at runtime when `details` is on | Wikipedia | CC BY-SA 4.0 (text only) |
| Card photos (not shipped) | fetched at runtime when `details` is on | Wikimedia Commons | each image under its own licence (see its file page) |

## Phosphor Icons

The badge glyphs in `dist/icons/` and `dist/sprites/` are drawn from Phosphor Icons
(https://phosphoricons.com, package `@phosphor-icons/core`), used under the MIT License,
except the custom glyphs from `icons/glyphs/` (`stupa`), which are Blip's original work
under Blip's own MIT License.
The badge frame around them is Blip's own and is released under CC0. The build
copies the text below into `dist/icons/LICENSE.txt`, so it travels with the icons.

```
MIT License

Copyright (c) 2023 Phosphor Icons

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Nunito

The label glyphs in `dist/fonts/` are generated from the Nunito typeface
(https://github.com/googlefonts/nunito), used under the SIL Open Font License 1.1.
The static Black, Bold and Bold Italic instances were cut from the upstream variable fonts. The
full licence is in `fonts/OFL.txt` and `dist/fonts/OFL.txt`.

```
Copyright 2014 The Nunito Project Authors (https://github.com/googlefonts/nunito)
```

## Map data and tiles

Blip is a style: it ships no map data. By default it reads vector tiles from
OpenFreeMap (https://openfreemap.org), which are built from OpenStreetMap data
in the OpenMapTiles schema. Every style Blip generates for these default tiles
carries the attribution they require, and MapLibre shows it in the map corner:

> OpenFreeMap © OpenMapTiles Data from OpenStreetMap

- **OpenStreetMap** data is © OpenStreetMap contributors, available under the
  Open Database License (ODbL) 1.0: https://www.openstreetmap.org/copyright
- **OpenMapTiles** schema and styles are © OpenMapTiles, CC-BY 4.0:
  https://www.openmaptiles.org/ and https://github.com/openmaptiles/openmaptiles
- **OpenFreeMap** is a free, public tile host by Zsolt Ero, with no SLA:
  https://openfreemap.org. If you point Blip at other tiles (the `tiles`
  option), Blip leaves this credit out and MapLibre shows the attribution from
  your provider's TileJSON instead; pass the `attribution` option when the
  TileJSON has none. Keep the attribution your provider asks for.

Do not remove the attribution control from a map that uses these tiles.

## Card details: OpenStreetMap (Overpass API) and Wikipedia

With the `details` option of `enableInteraction` on (it is off by default), a
tapped badge's card is filled at runtime with data Blip does not ship:

- **OpenStreetMap** opening hours, website, cuisine and phone, read through the
  Overpass API (default `https://overpass-api.de/api/interpreter`). The data is
  © OpenStreetMap contributors under the Open Database License (ODbL) 1.0:
  https://www.openstreetmap.org/copyright
- **Wikipedia** article summaries, under the Creative Commons
  Attribution-ShareAlike 4.0 licence (https://creativecommons.org/licenses/by-sa/4.0/).
  That licence covers the text only.
- **Wikimedia Commons** lead images (served from upload.wikimedia.org), each
  under its own licence and with its own author, as stated on its Commons file
  page. They are not covered by Wikipedia's text licence.

The card shows a credit line for each source it displays: "Summary: Wikipedia
(CC BY-SA)" linking to the article, "Photo: Wikimedia Commons" linking to the
image's file page (its licence and author), and "Details: © OpenStreetMap
contributors" linking to the copyright page. Keep those credits visible.
Nothing is fetched, and no name or coordinate leaves the browser, until a badge
is tapped with `details` on.

## MapLibre GL JS

Blip is made for MapLibre GL JS (https://maplibre.org), a peer dependency you
install yourself. The demo loads it from unpkg. MapLibre GL JS is
Copyright (c) 2023 MapLibre contributors, under the BSD 3-Clause License:
https://github.com/maplibre/maplibre-gl-js/blob/main/LICENSE.txt

## Build tools (not shipped)

The sprite sheets are rendered with sharp (Apache-2.0); the glyph PBFs were cut
with fonttools (MIT) and `build_pbf_glyphs` (BSD-3-Clause); styles are checked
with `@maplibre/maplibre-gl-style-spec` (ISC). None of them is part of the
published files. The sprite and icon files contain only Phosphor glyphs, Blip's
own glyphs and Blip's own frame artwork.
