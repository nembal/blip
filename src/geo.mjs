// Small coordinate helpers shared by the modules. Internal: not a package export.

/** Rounds to 6 decimals (about 0.1 m). */
export const round6 = (n) => Number(n.toFixed(6))

/** Wraps a longitude into [-180, 180). */
export const wrapLng = (lng) => (lng >= -180 && lng < 180 ? lng : ((((lng + 180) % 360) + 360) % 360) - 180)
