import { campusCenter, campusRadiusMeters, mapsConfig } from '../config';
import { isOnCampus } from '../domain/campus';
import { campusLocationSchema } from '../domain/schemas';
import type { CampusLocation, Point } from '../domain/types';

type MapsWindow = Window & {
  initSherlostMaps?: () => void;
  gm_authFailure?: () => void;
};
type Libraries = {
  map: google.maps.MapsLibrary;
  marker: google.maps.MarkerLibrary;
  visualization?: google.maps.VisualizationLibrary;
};
export interface SearchPlace extends CampusLocation { id: string }

let pending: Promise<void> | undefined;
const MAP_TIMEOUT = 12_000;

function load(): Promise<void> {
  if (!mapsConfig.key) return Promise.reject(new Error('Google Maps is unavailable.'));
  if (pending) return pending;
  const browser = window as MapsWindow;
  pending = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    const url = new URL('https://maps.googleapis.com/maps/api/js');
    url.search = new URLSearchParams({
      key: mapsConfig.key ?? '', v: 'quarterly', loading: 'async', callback: 'initSherlostMaps',
      auth_referrer_policy: 'origin',
    }).toString();
    const timer = setTimeout(fail, MAP_TIMEOUT);
    function fail(): void {
      clearTimeout(timer);
      script.remove();
      delete browser.initSherlostMaps;
      reject(new Error('Google Maps could not load. Check the browser API key and allowed origins.'));
    }
    browser.gm_authFailure = () => {
      fail();
      browser.dispatchEvent(new Event('sherlost-maps-auth-error'));
    };
    browser.initSherlostMaps = () => {
      clearTimeout(timer);
      delete browser.initSherlostMaps;
      resolve();
    };
    script.onerror = fail;
    script.src = url.toString();
    script.async = true;
    script.referrerPolicy = 'strict-origin-when-cross-origin';
    document.head.append(script);
  }).catch((error: unknown) => {
    pending = undefined;
    throw error;
  });
  return pending;
}

/** Lazily imports platform map, advanced markers, and optional heatmap visualization library. */
export async function mapLibraries(): Promise<Libraries> {
  await load();
  const [map, marker, visualization] = await Promise.all([
    google.maps.importLibrary('maps') as Promise<google.maps.MapsLibrary>,
    google.maps.importLibrary('marker') as Promise<google.maps.MarkerLibrary>,
    google.maps.importLibrary('visualization').then((lib) => lib as google.maps.VisualizationLibrary).catch(() => undefined),
  ]);
  return { map, marker, visualization };
}

/** Geocodes typed campus place names via Google Geocoding and Places APIs within campus bounds. */
export async function searchCampusPlaces(query: string): Promise<SearchPlace[]> {
  const textQuery = query.trim();
  if (textQuery.length < 2 || textQuery.length > 100) throw new Error('Enter a place name between 2 and 100 characters.');
  await load();
  const latitudeSpan = campusRadiusMeters / 110_500;
  const longitudeSpan = latitudeSpan / Math.cos(campusCenter.lat * Math.PI / 180);
  const [{ Place }, geocoding] = await Promise.all([
    google.maps.importLibrary('places') as Promise<google.maps.PlacesLibrary>,
    google.maps.importLibrary('geocoding') as Promise<google.maps.GeocodingLibrary>,
  ]);
  const [placeResult, geoResult] = await Promise.all([
    Place.searchByText({
      textQuery, fields: ['id', 'displayName', 'location'], maxResultCount: 6,
      locationRestriction: {
        north: campusCenter.lat + latitudeSpan, south: campusCenter.lat - latitudeSpan,
        east: campusCenter.lng + longitudeSpan, west: campusCenter.lng - longitudeSpan,
      }, region: 'in',
    }).catch(() => ({ places: [] })),
    new geocoding.Geocoder().geocode({ address: textQuery, region: 'in' }).catch(() => ({ results: [] })),
  ]);
  const fromPlaces = placeResult.places.flatMap((place) => {
    const point = place.location?.toJSON();
    const parsed = campusLocationSchema.safeParse({ ...point, name: place.displayName?.slice(0, 90) });
    return parsed.success && place.id && isOnCampus(parsed.data) ? [{ ...parsed.data, id: place.id }] : [];
  });
  const fromGeo = geoResult.results.flatMap((entry) => {
    const point = entry.geometry.location.toJSON();
    const parsed = campusLocationSchema.safeParse({ ...point, name: entry.formatted_address.slice(0, 90) });
    return parsed.success && entry.place_id && isOnCampus(parsed.data) ? [{ ...parsed.data, id: `geo-${entry.place_id}` }] : [];
  });
  return [...new Map([...fromPlaces, ...fromGeo].map((item) => [item.id, item])).values()].slice(0, 6);
}

const coordinate = ({ lat, lng }: Point): string => `${lat},${lng}`;

/** Builds a user-initiated walking directions URL with optional intermediate stops. */
export function directionsUrl(destination: Point, origin?: Point, waypoints: readonly Point[] = []): string {
  const url = new URL('https://www.google.com/maps/dir/');
  url.search = new URLSearchParams({
    api: '1', destination: coordinate(destination), travelmode: 'walking',
    ...(origin ? { origin: coordinate(origin) } : {}),
    ...(waypoints.length ? { waypoints: waypoints.slice(0, 3).map(coordinate).join('|') } : {}),
  }).toString();
  return url.toString();
}
