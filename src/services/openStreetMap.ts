import { z } from 'zod';
import { campusCenter, campusLocations, campusRadiusMeters, osmConfig } from '../config';
import { isOnCampus } from '../domain/campus';
import type { Point } from '../domain/types';
import type { SearchPlace } from './maps';

const photonResponse = z.object({
  features: z.array(z.object({
    geometry: z.object({ type: z.literal('Point'), coordinates: z.tuple([z.number(), z.number()]) }),
    properties: z.object({ name: z.string().optional(), street: z.string().optional(), city: z.string().optional() }),
  })).max(20),
});
const cache = new Map<string, { until: number; places: SearchPlace[] }>();
let lastQuery = 0;
const coordinate = ({ lat, lng }: Point): string => `${lat.toFixed(6)},${lng.toFixed(6)}`;

/** Returns an OpenStreetMap link to a landmark or walking directions between two explicit points. */
export function osmDirectionsUrl(destination: Point, origin?: Point): string {
  if (!origin) {
    const url = new URL('https://www.openstreetmap.org/');
    url.searchParams.set('mlat', destination.lat.toFixed(6));
    url.searchParams.set('mlon', destination.lng.toFixed(6));
    url.hash = `map=18/${destination.lat.toFixed(6)}/${destination.lng.toFixed(6)}`;
    return url.toString();
  }
  const url = new URL('https://www.openstreetmap.org/directions');
  url.searchParams.set('engine', 'fossgis_osrm_foot');
  url.searchParams.set('route', `${coordinate(origin)};${coordinate(destination)}`);
  return url.toString();
}

/** Finds matching campus landmarks and requests nearby OpenStreetMap places only on explicit search. */
export async function searchOsmPlaces(input: string): Promise<{ places: SearchPlace[]; networkUnavailable: boolean }> {
  const query = input.trim();
  if (query.length < 2 || query.length > 100) throw new Error('Enter a place name between 2 and 100 characters.');
  const key = query.toLocaleLowerCase('en-IN');
  const local = Object.entries(campusLocations)
    .filter(([, place]) => key.split(/\s+/).every((part) => place.name.toLowerCase().includes(part)))
    .map(([id, place]) => ({ id: `landmark-${id}`, ...place }));
  const now = Date.now();
  const previous = cache.get(key);
  if (previous && previous.until > now) return { places: previous.places, networkUnavailable: false };
  if (now - lastQuery < 1200) return { places: local, networkUnavailable: true };
  lastQuery = now;
  const extent = campusRadiusMeters / 110_500;
  const longitude = extent / Math.cos(campusCenter.lat * Math.PI / 180);
  const url = new URL(osmConfig.search);
  url.search = new URLSearchParams({
    q: query, lat: String(campusCenter.lat), lon: String(campusCenter.lng), limit: '6',
    bbox: [campusCenter.lng - longitude, campusCenter.lat - extent,
      campusCenter.lng + longitude, campusCenter.lat + extent].join(','),
  }).toString();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' });
    if (!response.ok) throw new Error('OpenStreetMap search is unavailable.');
    const { features } = photonResponse.parse(await response.json());
    const matches = features.flatMap(({ geometry: { coordinates: [lng, lat] }, properties }) => {
      const place = { lat, lng, name: (properties.name ?? properties.street ?? '').trim().slice(0, 90) };
      return place.name && isOnCampus(place) ? [{ ...place, id: `osm-${coordinate(place)}-${place.name}` }] : [];
    });
    const places = [...new Map([...local, ...matches].map((place) => [place.id, place])).values()].slice(0, 8);
    if (cache.size >= 80) cache.delete(cache.keys().next().value ?? '');
    cache.set(key, { until: now + 10 * 60_000, places });
    return { places, networkUnavailable: false };
  } catch {
    return { places: local, networkUnavailable: true };
  } finally {
    clearTimeout(timeout);
  }
}
