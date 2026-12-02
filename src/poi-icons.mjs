// OpenMapTiles `poi` class (or subclass, which wins when present) → icon name
// in icons/manifest.json. Classes not listed here are not drawn. Noisy
// street furniture and small shops (clothes, shoes, massage; bus stops, bins, gates, bollards, benches) is left out on
// purpose so the map stays calm.
export const POI_ICON = {
  // food and drink
  restaurant: 'restaurant',
  fast_food: 'burger',
  food_court: 'street-food',
  cafe: 'coffee',
  bakery: 'bakery',
  ice_cream: 'dessert',
  bar: 'cocktail',
  nightclub: 'club',
  pub: 'beer',
  beer: 'beer',
  // sleep
  hotel: 'hotel',
  hostel: 'hostel',
  guest_house: 'guesthouse',
  lodging: 'hotel',
  // shopping
  mall: 'mall',
  supermarket: 'supermarket',
  marketplace: 'market',
  // culture and outdoors
  museum: 'museum',
  art_gallery: 'gallery',
  artwork: 'gallery',
  attraction: 'landmark',
  monument: 'landmark',
  library: 'library',
  theatre: 'theatre',
  cinema: 'cinema',
  buddhist: 'temple',
  place_of_worship: 'temple',
  mosque: 'mosque',
  church: 'church',
  park: 'park',
  garden: 'garden',
  swimming_pool: 'swim',
  sports_centre: 'gym',
  // services
  atm: 'atm',
  bank: 'bank',
  pharmacy: 'pharmacy',
  hospital: 'hospital',
  clinic: 'hospital',
  police: 'police',
  post_office: 'post',
  school: 'school',
  university: 'school',
  toilets: 'toilet',
  fuel: 'fuel',
  charging_station: 'ev-charging',
  parking: 'parking',
  taxi: 'taxi',
  // transit
  subway: 'metro',
  station: 'train',
  halt: 'train',
  bus_station: 'bus',
  ferry_terminal: 'ferry',
  dock: 'boat',
  marina: 'boat',
  airport: 'airport',
  aerodrome: 'airport',
}

// Classes the transit layer owns.
export const TRANSIT_CLASSES = ['railway', 'ferry_terminal', 'airport']

// The badge a POI feature gets, as the style's `icon-image` expression computes
// it: the subclass if set, else the class, looked up in POI_ICON; '' when none.
export function poiIconFor(properties = {}) {
  const key = properties.subclass ?? properties.class
  return typeof key === 'string' && Object.hasOwn(POI_ICON, key) ? POI_ICON[key] : ''
}
