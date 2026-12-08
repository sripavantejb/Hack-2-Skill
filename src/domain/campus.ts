import { campusCenter, campusLocations, campusRadiusMeters } from '../config';
import { haversineMetres } from './geo';
import type { CampusLocation, Point } from './types';

/** Checks that a place or map pin is within this campus's intake boundary. */
export function isOnCampus(point: Point): boolean {
  return haversineMetres(campusCenter, point) <= campusRadiusMeters;
}

/** Returns the closest named campus landmark for public map summaries. */
export function publicCampusZone(point: Point): CampusLocation {
  return Object.values(campusLocations).reduce<CampusLocation>((nearest, place) =>
    haversineMetres(point, place) < haversineMetres(point, nearest) ? place : nearest, campusLocations.library);
}
