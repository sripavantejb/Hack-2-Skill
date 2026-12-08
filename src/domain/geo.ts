import type { Point, RouteStop } from './types';

const EARTH_METRES = 6_371_008.8;
const radians = (value: number): number => value * Math.PI / 180;
const longitudeDelta = (first: number, second: number): number =>
  ((second - first + 540) % 360) - 180;

/** Returns the great-circle distance between two WGS84 coordinates in metres. */
export function haversineMetres(first: Point, second: Point): number {
  const latitude = Math.sin(radians(second.lat - first.lat) / 2);
  const longitude = Math.sin(radians(longitudeDelta(first.lng, second.lng)) / 2);
  const chord = latitude ** 2 + Math.cos(radians(first.lat)) * Math.cos(radians(second.lat)) * longitude ** 2;
  return 2 * EARTH_METRES * Math.asin(Math.sqrt(Math.min(1, chord)));
}

function project(point: Point, origin: Point): readonly [number, number] {
  return [
    EARTH_METRES * radians(longitudeDelta(origin.lng, point.lng)) * Math.cos(radians(origin.lat)),
    EARTH_METRES * radians(point.lat - origin.lat),
  ];
}

function segmentDistance(point: Point, start: Point, end: Point): number {
  const [x, y] = project(point, start);
  const [dx, dy] = project(end, start);
  const lengthSquared = dx ** 2 + dy ** 2;
  const fraction = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared));
  if (fraction === 0) return haversineMetres(point, start);
  if (fraction === 1) return haversineMetres(point, end);
  return Math.hypot(x - fraction * dx, y - fraction * dy);
}

export type PathProximity =
  | { metres: number; kind: 'stop'; stop: RouteStop }
  | { metres: number; kind: 'segment'; from: RouteStop; to: RouteStop };

/** Finds the closest stop or segment on a campus-scale route, in travel order. */
export function pathProximity(
  point: Point,
  [first, ...rest]: readonly [RouteStop, ...RouteStop[]],
): PathProximity {
  let best: PathProximity = { metres: haversineMetres(point, first), kind: 'stop', stop: first };
  let previous = first;
  for (const stop of rest) {
    const direct = haversineMetres(point, stop);
    if (direct < best.metres) best = { metres: direct, kind: 'stop', stop };
    const segment = segmentDistance(point, previous, stop);
    if (segment + 0.01 < best.metres) best = { metres: segment, kind: 'segment', from: previous, to: stop };
    previous = stop;
  }
  return best;
}
