import { z } from 'zod';
import type { CampusLocation } from './domain/types';

const campusName = z.string().trim().min(1).max(80).catch('Westbridge Campus');

export const config = {
  campusName: campusName.parse(typeof window === 'undefined' ? undefined : import.meta.env.VITE_CAMPUS_NAME),
  timeZone: 'Asia/Kolkata',
  timeZoneLabel: 'IST',
  utcOffset: '+05:30',
} as const;

export const campusLocations = {
  library: { name: 'Central Library', lat: 17.44548, lng: 78.35111 },
  cafeteria: { name: 'Student Cafeteria', lat: 17.44391, lng: 78.34985 },
  engineering: { name: 'Engineering Block', lat: 17.44630, lng: 78.35002 },
  sports: { name: 'Sports Complex', lat: 17.44194, lng: 78.35270 },
  auditorium: { name: 'Main Auditorium', lat: 17.44483, lng: 78.35237 },
  gate: { name: 'North Gate', lat: 17.44811, lng: 78.35072 },
  commons: { name: 'Student Commons', lat: 17.44491, lng: 78.35060 },
  lab: { name: 'Innovation Lab', lat: 17.44677, lng: 78.35144 },
} satisfies Record<string, CampusLocation>;

export const campusCenter = { lat: 17.44548, lng: 78.35111 };
export const campusRadiusMeters = 1500;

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
