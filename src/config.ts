import { z } from 'zod';
import { CAMPUS_CENTER, CAMPUS_LOCATIONS, CAMPUS_RADIUS_METERS } from './domain/campusData';
import { readRuntimePublicConfig } from './services/publicRuntime';

const campusName = z.string().trim().min(1).max(80).catch('Westbridge Campus');

export const config = {
  campusName: campusName.parse(typeof window === 'undefined' ? undefined : import.meta.env.VITE_CAMPUS_NAME),
  timeZone: 'Asia/Kolkata',
  timeZoneLabel: 'IST',
  utcOffset: '+05:30',
} as const;

export const campusLocations = CAMPUS_LOCATIONS;
export const campusCenter = CAMPUS_CENTER;
export const campusRadiusMeters = CAMPUS_RADIUS_METERS;

/** Reports whether the server-supplied public config selected Google Maps. */
export function prefersGoogleMap(): boolean {
  return readRuntimePublicConfig().mapsProvider === 'google';
}

const mapsKeySchema = z.string().trim().regex(/^[A-Za-z0-9_-]{20,100}$/);
export const mapsConfig = {
  get key(): string | undefined {
    return mapsKeySchema.safeParse(readRuntimePublicConfig().mapsBrowserKey).data;
  },
  mapId: 'DEMO_MAP_ID',
};

const clientHttps = z.string().url().refine((value) => new URL(value).protocol === 'https:');
export const osmConfig = {
  tiles: clientHttps.catch('https://tile.openstreetmap.org/{z}/{x}/{y}.png')
    .parse(typeof window === 'undefined' ? undefined : import.meta.env.VITE_OSM_TILE_URL),
  search: clientHttps.catch('https://photon.komoot.io/api/')
    .parse(typeof window === 'undefined' ? undefined : import.meta.env.VITE_OSM_SEARCH_URL),
};
