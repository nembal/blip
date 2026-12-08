// Blip's layers, written against the OpenMapTiles schema.
// The look: flat fills, pale roads with no casing, blocky buildings, and large
// white outlined place names. No shoreline/depth band (the data has no depth).

import { POI_ICON, TRANSIT_CLASSES } from './poi-icons.mjs'

const SRC = 'openmaptiles'

// English first, then romanised. Places with only a non-Latin name get no
// label. Never use `name_en` or `name`: OpenMapTiles fills `name_en` with the
// local-script name when there is no English one, which leaks Thai script.
const NAME = ['coalesce', ['get', 'name:en'], ['get', 'name:latin']]

const PLACE_FONT = ['Nunito Black'] // place names
const ROAD_FONT = ['Nunito Bold'] // road and POI names
const WATER_FONT = ['Nunito Bold Italic'] // water names

const isClass = (...classes) => ['match', ['get', 'class'], classes, true, false]
const notTunnel = ['!=', ['get', 'brunnel'], 'tunnel']
const isTunnel = ['==', ['get', 'brunnel'], 'tunnel']
const isLine = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false]

// Road width in pixels by zoom: [zoom, width] stops on an exponential curve so
// roads thicken the way they do on a game map as you close in.
const width = (...stops) => ['interpolate', ['exponential', 1.6], ['zoom'], ...stops.flat()]

// OpenMapTiles landuse classes → palette key. Drawn in this order, under the
// greens (pitches go on top of the greens, see below).
const LANDUSE = [
  { id: 'residential', classes: ['residential'], color: 'residential' },
  { id: 'commercial', classes: ['commercial', 'retail'], color: 'commercial' },
  { id: 'industrial', classes: ['industrial', 'railway', 'military'], color: 'industrial' },
  { id: 'civic', classes: ['school', 'university', 'hospital', 'college', 'kindergarten'], color: 'civic' },
]

const ROADS = [
  // id, classes, minzoom, colour key, width stops
  { id: 'path', classes: ['path', 'track'], minzoom: 15, color: 'path', w: [[15, 0.8], [18, 4]], dash: [1, 1.5] },
  { id: 'service', classes: ['service'], minzoom: 15, color: 'roadMinor', w: [[15, 0.8], [18, 8], [20, 22]] },
  { id: 'minor', classes: ['minor'], minzoom: 13, color: 'roadMinor', w: [[13, 0.6], [15, 3], [18, 16], [20, 44]] },
  { id: 'tertiary', classes: ['secondary', 'tertiary'], minzoom: 10, color: 'roadMajor', w: [[10, 0.6], [13, 2.4], [15, 6], [18, 24], [20, 60]] },
  { id: 'primary', classes: ['primary', 'trunk'], minzoom: 7, color: 'roadMajor', w: [[7, 0.6], [11, 1.8], [13, 3.6], [15, 9], [18, 30], [20, 72]] },
  { id: 'motorway', classes: ['motorway'], minzoom: 5, color: 'roadMotorway', w: [[5, 0.6], [10, 2], [13, 4.5], [15, 11], [18, 34], [20, 80]] },
]

function roadLayers(p, group) {
  const brunnel = group === 'tunnel' ? isTunnel : notTunnel
  return ROADS.map((r) => ({
    id: `${group}-${r.id}`,
    type: 'line',
    source: SRC,
    'source-layer': 'transportation',
    minzoom: r.minzoom,
    filter: ['all', isLine, brunnel, isClass(...r.classes)],
    layout: { 'line-cap': r.dash ? 'butt' : 'round', 'line-join': 'round' },
    paint: {
      'line-color': p[r.color],
      'line-width': width(...r.w),
      ...(r.dash ? { 'line-dasharray': r.dash } : {}),
      ...(group === 'tunnel' ? { 'line-opacity': 0.45 } : {}),
    },
  }))
}

const placeLabel = (p, { id, classes, minzoom, maxzoom, size, spacing = 0, upper = false }) => ({
  id,
  type: 'symbol',
  source: SRC,
  'source-layer': 'place',
  minzoom,
  ...(maxzoom ? { maxzoom } : {}),
  filter: isClass(...classes),
  layout: {
    'text-field': NAME,
    'text-font': PLACE_FONT,
    'text-size': ['interpolate', ['linear'], ['zoom'], ...size.flat()],
    'text-max-width': 7,
    'text-letter-spacing': spacing,
    'text-padding': 6,
    ...(upper ? { 'text-transform': 'uppercase' } : {}),
    'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
  },
  paint: {
    'text-color': p.label,
    'text-halo-color': p.labelHalo,
    'text-halo-width': ['interpolate', ['linear'], ['zoom'], 4, 1.4, 12, 2.2, 16, 3],
  },
})

// Layer order matters: MapLibre places symbols from the top layer down, so
// poi-transit is emitted after poi-general and claims collision space before
// general POIs; both sit under the place labels.
// Badge symbol layer on the poi source-layer. `key` is the subclass if set,
// else the class, looked up in POI_ICON; unmapped features get no icon and are
// dropped by the filter.
const poiKey = ['coalesce', ['get', 'subclass'], ['get', 'class']]
const poiIcon = ['match', poiKey, ...Object.entries(POI_ICON).flat(), '']
const hasIcon = ['!=', poiIcon, '']
const hasName = ['!=', NAME, null]
const isTransit = ['match', ['get', 'class'], TRANSIT_CLASSES, true, false]
const poiLayer = (p, { id, filter, minzoom, nameZoom }) => ({
  id,
  type: 'symbol',
  source: SRC,
  'source-layer': 'poi',
  minzoom,
  filter,
  layout: {
    'icon-image': poiIcon,
    'icon-size': ['step', ['zoom'], 0.75, 16, 1],
    'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
    'icon-allow-overlap': false,
    'icon-padding': 10,
    'text-field': ['step', ['zoom'], '', nameZoom, NAME],
    'text-font': ROAD_FONT,
    // Captions grow with the badges: readable at z16, roomy at z18.
    'text-size': ['interpolate', ['linear'], ['zoom'], 13, 11.5, 16, 12, 18, 14],
    'text-anchor': 'top',
    'text-offset': [0, 1.3],
    'text-max-width': 7,
    'text-optional': true,
  },
  paint: { 'text-color': p.label, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.6 },
})

export function layers(p, { pois = 'transit', buildings3d = false } = {}) {
  return [
    { id: 'background', type: 'background', paint: { 'background-color': p.land } },

    // ── Ground ────────────────────────────────────────────────────────────
    // District tints: each landuse class gets its own pastel so the city reads
    // as neighbourhoods rather than one grey sheet.
    ...LANDUSE.map(({ id, classes, color }) => ({
      id: `landuse-${id}`,
      type: 'fill',
      source: SRC,
      'source-layer': 'landuse',
      filter: isClass(...classes),
      paint: { 'fill-color': p[color] },
    })),
    {
      id: 'landcover-green',
      type: 'fill',
      source: SRC,
      'source-layer': 'landcover',
      filter: isClass('wood', 'grass', 'farmland', 'wetland'),
      paint: { 'fill-color': p.green, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.5, 11, 1] },
    },
    { id: 'park', type: 'fill', source: SRC, 'source-layer': 'park', paint: { 'fill-color': p.green } },
    {
      id: 'landuse-green',
      type: 'fill',
      source: SRC,
      'source-layer': 'landuse',
      filter: isClass('cemetery', 'garden'),
      paint: { 'fill-color': p.green },
    },
    {
      id: 'landuse-pitch',
      type: 'fill',
      source: SRC,
      'source-layer': 'landuse',
      filter: isClass('pitch', 'stadium', 'playground'),
      paint: { 'fill-color': p.pitch },
    },
    {
      id: 'sand',
      type: 'fill',
      source: SRC,
      'source-layer': 'landcover',
      filter: isClass('sand'),
      paint: { 'fill-color': p.sand },
    },

    // ── Water ─────────────────────────────────────────────────────────────
    {
      id: 'waterway',
      type: 'line',
      source: SRC,
      'source-layer': 'waterway',
      filter: notTunnel,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': p.waterLine,
        'line-width': [
          'interpolate', ['exponential', 1.5], ['zoom'],
          9, ['match', ['get', 'class'], 'river', 1.2, 0.4],
          14, ['match', ['get', 'class'], 'river', 4, ['canal'], 2.5, 1.2],
          18, ['match', ['get', 'class'], 'river', 14, ['canal'], 10, 5],
        ],
      },
    },
    { id: 'water', type: 'fill', source: SRC, 'source-layer': 'water', filter: notTunnel, paint: { 'fill-color': p.water } },

    // ── Airports ──────────────────────────────────────────────────────────
    {
      id: 'aeroway-area',
      type: 'fill',
      source: SRC,
      'source-layer': 'aeroway',
      minzoom: 11,
      filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false],
      paint: { 'fill-color': p.runway },
    },
    {
      id: 'aeroway-runway',
      type: 'line',
      source: SRC,
      'source-layer': 'aeroway',
      minzoom: 10,
      filter: ['all', isLine, isClass('runway', 'taxiway')],
      paint: {
        'line-color': p.runway,
        'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 10, ['match', ['get', 'class'], 'runway', 1.5, 0.5], 16, ['match', ['get', 'class'], 'runway', 40, 10]],
      },
    },

    // ── Roads and rail ────────────────────────────────────────────────────
    ...roadLayers(p, 'tunnel'),
    {
      id: 'road-area',
      type: 'fill',
      source: SRC,
      'source-layer': 'transportation',
      filter: ['all', ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false], notTunnel],
      paint: { 'fill-color': p.roadMinor },
    },
    {
      id: 'rail',
      type: 'line',
      source: SRC,
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['all', notTunnel, isClass('rail')],
      paint: {
        'line-color': p.rail,
        'line-width': width([11, 0.6], [15, 1.6], [18, 4]),
        'line-dasharray': [3, 2],
      },
    },
    ...roadLayers(p, 'road'),
    // Metro / skytrain lines sit above the streets, in the one loud colour.
    // OpenMapTiles puts them in class `transit` (subclass subway, light_rail,
    // monorail, tram). Underground stretches (the MRT) are brunnel=tunnel and
    // get their own solid layer in a deeper colour (transitTunnel) so they read
    // as "below the street" without the faint dash that got lost on busy land.
    ...[false, true].map((underground) => ({
      id: underground ? 'transit-tunnel' : 'transit',
      type: 'line',
      source: SRC,
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['all', isLine, underground ? isTunnel : notTunnel, isClass('transit')],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': underground ? p.transitTunnel ?? p.transit : p.transit,
        'line-width': width([11, 1], [15, 2.6], [18, 6]),
      },
    })),

    // ── Buildings ─────────────────────────────────────────────────────────
    // Flat blocks by default. With buildings3d the flat fill hands over to
    // extrusions at z15, raised from render_min_height to render_height.
    {
      id: 'building',
      type: 'fill',
      source: SRC,
      'source-layer': 'building',
      minzoom: 13.5,
      ...(buildings3d ? { maxzoom: 15 } : {}),
      paint: {
        'fill-color': p.building,
        'fill-outline-color': p.buildingEdge,
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13.5, 0, 14.5, 1],
      },
    },
    ...(buildings3d
      ? [{
          id: 'building-3d',
          type: 'fill-extrusion',
          source: SRC,
          'source-layer': 'building',
          minzoom: 15,
          paint: {
            'fill-extrusion-color': p.buildingTop,
            'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 0],
            'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
            'fill-extrusion-opacity': 0.9,
          },
        }]
      : []),

    // ── Boundaries ────────────────────────────────────────────────────────
    {
      id: 'boundary-country',
      type: 'line',
      source: SRC,
      'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': p.boundary, 'line-width': width([3, 0.8], [10, 2.5]), 'line-dasharray': [4, 2] },
    },

    // ── Labels ────────────────────────────────────────────────────────────
    {
      id: 'water-name',
      type: 'symbol',
      source: SRC,
      'source-layer': 'water_name',
      layout: {
        'text-field': NAME,
        'text-font': WATER_FONT,
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 11, 14, 15],
        'text-letter-spacing': 0.12,
        'text-max-width': 6,
      },
      paint: { 'text-color': p.waterLabel, 'text-halo-color': p.waterLabelHalo, 'text-halo-width': 1 },
    },
    {
      id: 'waterway-name',
      type: 'symbol',
      source: SRC,
      'source-layer': 'waterway',
      minzoom: 13,
      filter: isLine,
      layout: {
        'symbol-placement': 'line',
        'text-field': NAME,
        'text-font': WATER_FONT,
        'text-size': 12,
        'text-letter-spacing': 0.1,
      },
      paint: { 'text-color': p.waterLabel, 'text-halo-color': p.waterLabelHalo, 'text-halo-width': 1 },
    },
    {
      id: 'road-name',
      type: 'symbol',
      source: SRC,
      'source-layer': 'transportation_name',
      minzoom: 14,
      filter: ['step', ['zoom'], isClass('motorway', 'trunk', 'primary', 'secondary', 'tertiary'), 15.5, true],
      layout: {
        'symbol-placement': 'line',
        'text-field': NAME,
        'text-font': ROAD_FONT,
        'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10.5, 18, 14],
        'text-letter-spacing': 0.04,
        'symbol-spacing': 320,
      },
      paint: { 'text-color': p.label, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.4 },
    },
    // Badges go under the place labels: MapLibre places symbols from the top
    // layer down, so neighbourhood names ("Siam") win collisions with badges.
    ...(pois === 'all' ? [
      poiLayer(p, {
        id: 'poi-general',
        filter: ['all', hasName, ['!', isTransit], hasIcon],
        minzoom: 15.5,
        nameZoom: 16,
      }),
    ] : []),
    ...(pois === 'none' ? [] : [
      poiLayer(p, {
        id: 'poi-transit',
        filter: ['all', hasName, isTransit, hasIcon],
        minzoom: 13,
        nameZoom: 13,
      }),
    ]),
    placeLabel(p, { id: 'place-neighbourhood', classes: ['neighbourhood', 'quarter'], minzoom: 13, size: [[13, 12], [16, 20]] }),
    placeLabel(p, { id: 'place-suburb', classes: ['suburb', 'village', 'hamlet', 'island'], minzoom: 10.5, size: [[10.5, 13], [14, 24], [16, 30]] }),
    placeLabel(p, { id: 'place-town', classes: ['town'], minzoom: 7, size: [[7, 12], [12, 24], [15, 34]] }),
    placeLabel(p, { id: 'place-city', classes: ['city'], minzoom: 3, maxzoom: 13, size: [[3, 12], [8, 22], [12, 44]] }),
    placeLabel(p, { id: 'place-state', classes: ['state'], minzoom: 4, maxzoom: 8, size: [[4, 11], [8, 16]], spacing: 0.15, upper: true }),
    placeLabel(p, { id: 'place-country', classes: ['country'], minzoom: 1, maxzoom: 7, size: [[1, 12], [6, 26]], spacing: 0.1, upper: true }),
  ]
}
