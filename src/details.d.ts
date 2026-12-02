// Place details from OpenStreetMap (Overpass API) and Wikipedia, fetched at
// runtime. Every field is third-party data: treat it as untrusted text.

/** What a details lookup receives: the card's name and point (lng wrapped to [-180, 180)). */
export interface PlaceInfo {
  name?: string
  lng: number
  lat: number
}

export interface Details {
  /** A Wikipedia lead image (https, on wikimedia.org; anything else is dropped when rendered). */
  photo?: { src: string; alt: string; credit: string; href: string }
  /** The article's opening, trimmed to about 220 characters. */
  summary?: { text: string; source: 'Wikipedia'; href: string }
  /** The raw OSM opening_hours value, e.g. "Mo-Su 08:00-18:30". */
  openingHours?: string
  /** An http(s) URL; a bare host gets https://. */
  website?: string
  /** Readable OSM cuisine, e.g. "Thai, noodle soup". */
  cuisine?: string
  /** The OSM phone value as written. */
  phone?: string
}

export interface DetailsOptions {
  /** Look the place up in OpenStreetMap through the Overpass API. Default true. */
  osm?: boolean
  /** Add a Wikipedia summary and photo. Default true. */
  wikipedia?: boolean
  /** Wikipedia language for the geosearch fallback. Default 'en'. */
  lang?: string
  /** Default 'https://overpass-api.de/api/interpreter'. */
  overpassUrl?: string
  /** Each request is aborted after this many milliseconds. Default 6000. */
  timeoutMs?: number
}

/** Frozen. */
export declare const DETAILS_DEFAULTS: Readonly<Required<DetailsOptions>>

/**
 * Details for a named place, or null when nothing matches. Network errors,
 * timeouts and malformed responses also give null; it never rejects for them.
 * `signal` cancels every request.
 */
export declare function fetchPlaceDetails(info: PlaceInfo, options?: DetailsOptions, signal?: AbortSignal): Promise<Details | null>

/** fetchPlaceDetails with its outcome: `failed` when a request errored or timed out, `aborted` when `signal` fired. */
export declare function lookupPlaceDetails(info: PlaceInfo, options?: DetailsOptions, signal?: AbortSignal): Promise<{
  details: Details | null
  failed: boolean
  aborted: boolean
  error?: unknown
}>

/** Lower case, no accents, punctuation, symbols or whitespace: 'Kope & Co.' -> 'kopeco'. */
export declare function normaliseName(s: string): string
/** True when both names are equal (and non-empty) after normaliseName. */
export declare function namesMatch(a: string, b: string): boolean
/** The URL if it parses and is http: or https:, else null. With addScheme, a bare host gets https://. */
export declare function safeHttpUrl(value: unknown, options?: { addScheme?: boolean }): string | null
/** An https: URL on wikimedia.org or a subdomain, else null. */
export declare function safePhotoUrl(value: unknown): string | null
/** 'tel:' plus the + and digits of the first number, or null with fewer than 3 digits. */
export declare function telHref(phone: unknown): string | null
/** Whole sentences up to ~max characters, else whole words and '…'. Default max 220. */
export declare function trimSummary(text: string, max?: number): string
