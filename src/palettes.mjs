// Every colour in Blip lives here. A palette is the only thing that differs
// between the day and night styles, so the two cannot drift apart.
//
// The look is a game pause map: flat saturated water, warm yellow motorways,
// pastel district tints (residential, commercial, industrial, civic), bright
// greens and one loud pink for metro lines. Neutral grey is only the canvas.

export const day = {
  land: '#c6cfd3',
  residential: '#cdd3d2',
  commercial: '#e0bfdb', // commercial, retail: mauve
  industrial: '#b4bdca', // industrial, railway, military: cool slate
  civic: '#e3d9b0', // schools, universities, hospitals: cream
  green: '#7fc48f',
  pitch: '#6dbb7d', // pitches, stadiums, playgrounds
  sand: '#f0d27a',
  water: '#1f9fc4',
  waterLine: '#1f9fc4',
  building: '#93a3b3',
  buildingTop: '#aab9c7', // roof colour of 3D buildings
  buildingEdge: '#7f90a1',
  roadMinor: '#e1e6e9',
  roadMajor: '#f4f6f7',
  roadMotorway: '#ffd76a',
  path: '#d6dcdf',
  rail: '#6f7d8a',
  transit: '#ff5fa2',
  transitTunnel: '#6a2fb5', // underground metro: deep purple, solid
  runway: '#d9dfe2',
  boundary: '#6f7b85',
  label: '#ffffff',
  labelHalo: '#1b2a33',
  waterLabel: '#d4f1fa',
  waterLabelHalo: '#127a99',
}

export const night = {
  land: '#161a3d',
  residential: '#1b2046',
  commercial: '#36224f', // leans magenta
  industrial: '#232a45',
  civic: '#3e3825',
  green: '#1d4a4f', // leans teal
  pitch: '#1f5a55',
  sand: '#544a2e',
  water: '#2f3f9c',
  waterLine: '#2f3f9c',
  building: '#505d90', // darker than roadMajor so streets read at z17
  buildingTop: '#7988bb',
  buildingEdge: '#3e4874',
  roadMinor: '#454b78',
  roadMajor: '#a3a8d0',
  roadMotorway: '#e3a23f', // warm amber
  path: '#3a3f66',
  rail: '#5a6088',
  transit: '#ff5fa2',
  transitTunnel: '#b04dff', // underground metro: saturated violet, apart from the lavender roads
  runway: '#454b78',
  boundary: '#5a6088',
  label: '#ffffff',
  labelHalo: '#0b0d24',
  waterLabel: '#a3adf0',
  waterLabelHalo: '#1a1f4a',
}

export const palettes = { day, night }
export const PALETTE_KEYS = Object.keys(day)
// Keys added after 0.4.0. A custom palette may leave them out; the style falls
// back to an older key (transitTunnel → transit) so existing palettes keep working.
export const OPTIONAL_PALETTE_KEYS = ['transitTunnel']

// Highlight colours for user GeoJSON (see overlays.mjs). Saturated enough to
// read on both the pale day land and the deep navy night land. Not part of the
// day/night palettes: they are the same in both styles.
export const highlights = {
  pink: '#ff2e93',
  gold: '#ffc400',
  mint: '#14e0a0',
  sky: '#2bb6ff',
  violet: '#a064ff',
}
export const highlightText = '#ffffff'
// Halo of area titles: dark ink, so a title reads on its own tinted area.
export const highlightInk = '#1c1b2e'

// The live player marker (see player-marker.mjs). One set for both styles: a
// white arrow with a dark outline reads on pale day land and on navy night land.
// src/player-marker.css repeats them as its var() fallbacks (the defaults);
// keep them equal to these values.
export const player = {
  fill: '#ffffff',
  ink: '#1c1b2e',
  accuracy: '#3d8bff', // accuracy circle on the map layer
}
