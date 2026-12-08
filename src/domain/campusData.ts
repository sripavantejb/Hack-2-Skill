import type { CampusLocation } from './types';

export const CAMPUS_CENTER = { lat: 17.44548, lng: 78.35111 } as const;
export const CAMPUS_RADIUS_METERS = 1500;

export const CAMPUS_LOCATIONS = {
  library: { name: 'Central Library', lat: 17.44548, lng: 78.35111 },
  cafeteria: { name: 'Student Cafeteria', lat: 17.44391, lng: 78.34985 },
  engineering: { name: 'Engineering Block', lat: 17.44630, lng: 78.35002 },
  sports: { name: 'Sports Complex', lat: 17.44194, lng: 78.35270 },
  auditorium: { name: 'Main Auditorium', lat: 17.44483, lng: 78.35237 },
  gate: { name: 'North Gate', lat: 17.44811, lng: 78.35072 },
  commons: { name: 'Student Commons', lat: 17.44491, lng: 78.35060 },
  lab: { name: 'Innovation Lab', lat: 17.44677, lng: 78.35144 },
} satisfies Record<string, CampusLocation>;

export const SAFE_PICKUP_SPOTS: readonly CampusLocation[] = [
  { name: 'Central Library Front Desk', lat: CAMPUS_LOCATIONS.library.lat, lng: CAMPUS_LOCATIONS.library.lng },
  { name: 'North Gate Security Desk', lat: CAMPUS_LOCATIONS.gate.lat, lng: CAMPUS_LOCATIONS.gate.lng },
  { name: 'Student Commons Info Desk', lat: CAMPUS_LOCATIONS.commons.lat, lng: CAMPUS_LOCATIONS.commons.lng },
];

