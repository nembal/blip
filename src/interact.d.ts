// The maplibre-gl namespace and map are typed structurally, so this file needs
// no import from maplibre-gl: pass `maplibregl` and your `Map` as they are.
import type { Credit, Details, DetailsOptions, PlaceInfo } from './details.js'

export type { Credit, Details, DetailsOptions, PlaceInfo }

/** Frozen. */
export declare const DEFAULT_LAYERS: readonly ['poi-transit', 'poi-general']

export interface LngLatLike {
  lng: number
  lat: number
}

/** What a link builder receives. `name` is absent for a dropped pin. */
export interface LinkInfo {
  name?: string
  lng: number
  lat: number
}

/** A built-in "Open in…" link. */
export type LinkName = 'apple' | 'google' | 'osm'

/** A link of your own in the card's "Open in" row. */
export interface CustomLink {
  label: string
  href: (info: LinkInfo) => string
}

/** Frozen: ['apple', 'google', 'osm']. */
export declare const DEFAULT_LINKS: readonly ['apple', 'google', 'osm']

/** The URL builders behind the built-in links. Frozen. */
export declare const linkBuilders: Readonly<Record<LinkName, (info: LinkInfo) => string>>

/** What onSelect receives when a card opens for a feature. */
export interface SelectInfo {
  name: string
  /** Human label from subclass/class/kind, e.g. "Subway"; '' when unknown. */
  category: string
  /** Badge icon name: the feature's own `icon` property (e.g. 'stupa' on a highlight) if it is a safe name, else the POI class's, e.g. 'metro'. */
  icon?: string
  /** The card's anchor: the feature's point, or the click for lines and areas. */
  lng: number
  lat: number
  /** The interactive layer id that was tapped. */
  layer: string
  /** The feature's properties (from OpenStreetMap: untrusted). */
  properties: Record<string, unknown>
}

export interface PinHandle {
  readonly lng: number
  readonly lat: number
  /** Removes the pin (and its card, if open). Safe to call twice. */
  remove(): void
}

export interface InteractionOptions {
  /**
   * Interactive layer ids, first wins when one tap hits two. Default ['poi-transit', 'poi-general']; missing layers are fine.
   * Features of a GeoJSON source with an id (promoteId or generateId) get feature-state `hover` under the mouse and
   * `selected` while their card is open; highlightLayers draws both as a glow. Vector-tile POIs are left alone.
   */
  layers?: readonly string[]
  /** Right-click and touch long-press drop a pin and open its card. Default true. Long-press needs maplibre-gl >= 6.11. */
  pins?: boolean
  /** On a mouse or pen ((hover: hover) and (pointer: fine)), hovering a named feature shows its name in a tag. Default true; never on touch. */
  hoverNames?: boolean
  /**
   * Close the card by itself once its place is gone from view: moved off screen after a pan or zoom, or (for badges)
   * no longer drawn because the map zoomed out past the layer's minzoom or the layer was hidden or removed. Pin cards
   * close only off screen. Default true.
   */
  autoClose?: boolean
  /** Popup positioning padding: the card flips its anchor, and if it still pokes into this margin the map pans a little, so cards stay clear of your controls. Default 12 px on each side. */
  cardPadding?: { top?: number; right?: number; bottom?: number; left?: number }
  /** The card's "Open in" row, in order: built-in names or { label, href }. Default ['apple', 'google', 'osm']; [] shows no row. An unknown name throws. A link whose href is not http(s), or whose builder throws, is left out. */
  links?: ReadonlyArray<LinkName | CustomLink>
  /** @deprecated since 0.4.0: use `links`. When given, it replaces the Google Maps builder (a console warning when `links` has no 'google'). */
  linkFor?: (info: LinkInfo) => string
  /**
   * Fill badge cards with details (photo, summary, hours, cuisine, phone, website) on tap. Default false: no third-party
   * requests. true or an options object uses fetchPlaceDetails (OpenStreetMap Overpass API and Wikipedia; sends the
   * badge's name and coordinates there); a bad timeoutMs or overpassUrl throws. A function is called as (info, signal) and
   * its result rendered the same way, with only the `credits` it returns.
   */
  details?: boolean | DetailsOptions | ((info: PlaceInfo, signal: AbortSignal) => Promise<Details | null>)
  onSelect?: (info: SelectInfo) => void
  onPin?: (pin: PinHandle) => void
  /** Absolute URL of Blip's icons/ folder. Default: the style's metadata['blip:base'] + 'icons/'; none, no badge image. */
  iconBase?: string
}

export interface Interaction {
  /** Removes every handler, the open card and all pins, clears the hover and selected feature-state it set, and restores the cursor. */
  destroy(): void
  /** Adds a pin (no card opens). After destroy() it does nothing and returns null. */
  dropPin(lngLat: LngLatLike): PinHandle | null
  clearPins(): void
  /** Closes the open card, if any. */
  close(): void
}

/** The parts of the maplibre-gl namespace this module uses. */
export interface MaplibreLike {
  Popup: new (options: {
    className: string
    maxWidth: string
    closeButton: boolean
    focusAfterOpen: boolean
    closeOnClick?: boolean
    anchor?: 'bottom'
    offset?: number
    padding?: { top?: number; right?: number; bottom?: number; left?: number }
  }) => {
    setLngLat(lngLat: [number, number]): any
    setDOMContent(node: Node): any
    setOffset(offset: number): any
    addTo(map: any): any
    on(type: 'close', listener: () => void): any
    isOpen(): boolean
    getElement(): HTMLElement
    remove(): any
    /** Used to switch the night frame on an open card (blip-card--night). */
    addClassName?(className: string): any
    removeClassName?(className: string): any
  }
  Marker: new (options: { element: HTMLElement; anchor: 'bottom' }) => {
    setLngLat(lngLat: [number, number]): any
    addTo(map: any): any
    remove(): any
  }
}

/** The parts of a maplibre-gl Map this module uses. */
export interface MapLike {
  on(type: string, layerOrListener: string | ((e: any) => void), listener?: (e: any) => void): any
  off(type: string, layerOrListener: string | ((e: any) => void), listener?: (e: any) => void): any
  getCanvas(): { style: { cursor: string }; focus?(): void }
  getContainer(): { contains(node: Node | null): boolean; clientWidth?: number; clientHeight?: number; getBoundingClientRect?(): { left: number; top: number; right: number; bottom: number } }
  panBy?(offset: [number, number], options?: { duration?: number }): any
  once?(type: 'moveend', listener: () => void): any
  getStyle(): { metadata?: unknown } | undefined
  /** For autoClose; without them the card stays open until it is closed. */
  project?(lngLat: [number, number]): { x: number; y: number }
  getZoom?(): number
  getLayoutProperty?(layerId: string, name: string): unknown
  /** For hover and selected feature-state; without them, no feature-state is set. */
  getSource?(id: string): { type: string } | undefined
  getLayer?(id: string): { source?: string; minzoom?: number; maxzoom?: number } | undefined
  getFeatureState?(feature: { source: string; id: string | number }): Record<string, unknown> | undefined
  setFeatureState?(feature: { source: string; id: string | number }, state: Record<string, unknown>): void
}

export declare function enableInteraction(maplibregl: MaplibreLike, map: MapLike, options?: InteractionOptions): Interaction

/** Google Maps URL: a name search at the point (zoom 17), or a coordinate search without a name. Coordinates rounded to 6 decimals. */
export declare function googleMapsLink(info: LinkInfo): string

/** The badge icon name the style draws for a POI feature, or '' when none. */
export declare function poiIconFor(properties: { class?: string; subclass?: string }): string

/** English name, then romanised name, then a highlight title; undefined when none. */
export declare function featureName(properties: Record<string, unknown>): string | undefined

/** "place_of_worship" -> "Place of worship", from subclass, class or kind; '' when none. */
export declare function categoryLabel(properties: Record<string, unknown>): string
