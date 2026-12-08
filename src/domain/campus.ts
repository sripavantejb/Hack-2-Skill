import { CAMPUS_CENTER, CAMPUS_LOCATIONS, CAMPUS_RADIUS_METERS, SAFE_PICKUP_SPOTS } from './campusData';
import { haversineMetres } from './geo';
import type { CampusLocation, Point } from './types';

/** Checks that a place or map pin is within this campus's intake boundary. */
export function isOnCampus(point: Point): boolean {
  return haversineMetres(CAMPUS_CENTER, point) <= CAMPUS_RADIUS_METERS;
}

/** Returns the closest named campus landmark for public map summaries. */
export function publicCampusZone(point: Point): CampusLocation {
  return Object.values(CAMPUS_LOCATIONS).reduce<CampusLocation>((nearest, place) =>
    haversineMetres(point, place) < haversineMetres(point, nearest) ? place : nearest, CAMPUS_LOCATIONS.library);
}

/** Suggests the closest staffed safe campus desk for item handover. */
export function nearestSafeSpot(point: Point): CampusLocation {
  return SAFE_PICKUP_SPOTS.reduce<CampusLocation>((nearest, spot) =>
    haversineMetres(point, spot) < haversineMetres(point, nearest) ? spot : nearest, SAFE_PICKUP_SPOTS[0] ?? CAMPUS_LOCATIONS.library);
}
