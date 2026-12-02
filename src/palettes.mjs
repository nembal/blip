// Every colour in Blip lives here. A palette is the only thing that differs
// between the day and night styles, so the two cannot drift apart.

export const day = {
  land: '#aab4bb',
  landAlt: '#a2adb5', // industrial, commercial, airport ground
  green: '#9db5a0',
  sand: '#dcc67f',
  water: '#2d93b3',
  waterLine: '#2d93b3',
  building: '#8e9ba7',
  buildingEdge: '#7d8b98',
  roadMinor: '#c5ccd2',
  roadMajor: '#dde1e4',
  roadMotorway: '#ece4c6',
  path: '#bcc5cc',
  rail: '#7f8b95',
  transit: '#f08bb4',
  runway: '#c5ccd2',
  boundary: '#6f7b85',
  label: '#ffffff',
  labelHalo: '#1b2a33',
  waterLabel: '#bfe6f2',
  waterLabelHalo: '#1f7896',
}

export const night = {
  land: '#171b40',
  landAlt: '#1b2049',
  green: '#1a2a4a',
  sand: '#3d3a52',
  water: '#303b85',
  waterLine: '#303b85',
  building: '#7586ae',
  buildingEdge: '#5e6e96',
  roadMinor: '#4d5278',
  roadMajor: '#7b7f97',
  roadMotorway: '#a39c98',
  path: '#3a3f66',
  rail: '#5a6088',
  transit: '#f08bb4',
  runway: '#4d5278',
  boundary: '#5a6088',
  label: '#ffffff',
  labelHalo: '#0b0d24',
  waterLabel: '#8f98d8',
  waterLabelHalo: '#1a1f4a',
}

export const palettes = { day, night }
export const PALETTE_KEYS = Object.keys(day)
