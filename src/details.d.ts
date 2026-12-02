// Place details from OpenStreetMap (Overpass API) and Wikipedia, fetched at
// runtime. Every field is third-party data: treat it as untrusted text.

/** What a details lookup receives: the card's name and point (lng wrapped to [-180, 180)). */
export interface PlaceInfo {
  name?: string
  lng: number
  lat: number
}

/** A credit line under the card's details. `href` is shown as a link only if it is http(s). */
export interface Credit {
  label: string
  href?: string
}

export interface Details {
  /** A lead image (https, on wikimedia.org; anything else is dropped when rendered). The built-in fetcher sets credit 'Wikimedia Commons' and href to the file page, or 'Wikipedia' and the article for a wiki's local file. */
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
  /**
   * The credit lines to show, one per source shown. The built-in fetcher fills it
   * ("Summary: Wikipedia (CC BY-SA)", "Photo: Wikimedia Commons", "Details: © OpenStreetMap contributors").
   * A custom details function gets no credits unless it returns them.
   */
  credits?: Credit[]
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
  /** One deadline for the whole lookup (all requests), in milliseconds; what arrived by then is kept. Default 6000. */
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

/** The package version, sent in the Api-User-Agent header to Wikipedia. */
export declare const VERSION: string

/**
 * fetchPlaceDetails with its outcome. Overpass and the Wikipedia geosearch run in parallel under one deadline;
 * `onUpdate` is called with the details so far each time more arrives.
 */
export declare function lookupPlaceDetails(info: PlaceInfo, options?: DetailsOptions, signal?: AbortSignal, onUpdate?: (details: Details) => void): Promise<{
  details: Details | null
  /** A request errored or ran out of time: do not cache this result. */
  failed: boolean
  /** `signal` fired: write nothing. */
  aborted: boolean
  /** 'off' when options.osm is false. */
  osm: 'ok' | 'failed' | 'off'
  /** The Overpass failure is worth backing off from (network, timeout, HTTP 429 or 5xx, an error remark). */
  osmBackoff: boolean
  error?: unknown
}>

/** Options with undefined keys dropped, over the defaults; an invalid value falls back to its default. */
export declare function detailsSettings(options?: DetailsOptions): Required<DetailsOptions>

/** The Wikimedia Commons file page for an upload.wikimedia.org/wikipedia/commons/… image URL, else null. */
export declare function commonsFilePage(src: string): string | null

/** Lower case, no accents, punctuation, symbols or whitespace: 'Kope & Co.' -> 'kopeco'. */
export declare function normaliseName(s: string): string
/** True when both names are equal (and non-empty) after normaliseName. */
export declare function namesMatch(a: string, b: string): boolean
/** The URL if it parses and is http: or https:, else null. With addScheme, a bare host (also 'host:8080') gets https://. */
export declare function safeHttpUrl(value: unknown, options?: { addScheme?: boolean }): string | null
/** An https: URL on wikimedia.org or a subdomain, else null. */
export declare function safePhotoUrl(value: unknown): string | null
/** 'tel:' plus the + and digits of the first number, or null with fewer than 3 digits. */
export declare function telHref(phone: unknown): string | null
/** Whole sentences up to ~max characters, else whole words and '…'. Default max 220. */
export declare function trimSummary(text: string, max?: number): string
