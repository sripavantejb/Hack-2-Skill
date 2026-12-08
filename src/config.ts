import { z } from 'zod';
import { CAMPUS_CENTER, CAMPUS_LOCATIONS, CAMPUS_RADIUS_METERS } from './domain/campusData';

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

export const prefersGoogleMap = typeof window !== 'undefined' && import.meta.env.VITE_MAP_PROVIDER === 'google';
const mapsKeySchema = z.string().trim().regex(/^[A-Za-z0-9_-]{20,100}$/);
export const mapsConfig = {
  key: mapsKeySchema.safeParse(typeof window === 'undefined' ? undefined : import.meta.env.VITE_GOOGLE_MAPS_API_KEY).data,
  mapId: z.string().regex(/^[a-zA-Z0-9_-]{4,64}$/).catch('DEMO_MAP_ID')
    .parse(typeof window === 'undefined' ? undefined : import.meta.env.VITE_GOOGLE_MAPS_MAP_ID),
};

const clientHttps = z.string().url().refine((value) => new URL(value).protocol === 'https:');
export const osmConfig = {
  tiles: clientHttps.catch('https://tile.openstreetmap.org/{z}/{x}/{y}.png')
    .parse(typeof window === 'undefined' ? undefined : import.meta.env.VITE_OSM_TILE_URL),
  search: clientHttps.catch('https://photon.komoot.io/api/')
    .parse(typeof window === 'undefined' ? undefined : import.meta.env.VITE_OSM_SEARCH_URL),
};
