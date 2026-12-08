import { afterEach, expect, it, vi } from 'vitest';
import { campusCenter } from '../src/config';
import { searchOsmPlaces } from '../src/services/openStreetMap';

afterEach(() => vi.unstubAllGlobals());

it('validates Photon results, rejects remote places and reuses cached campus results', async () => {
  const response = Response.json({ features: [
    { properties: { name: 'Campus research library' },
      geometry: { type: 'Point', coordinates: [campusCenter.lng - .00014, campusCenter.lat + .0002] } },
    { properties: { name: 'Far away campus library' }, geometry: { type: 'Point', coordinates: [0, 0] } },
  ] });
  const fetch = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetch);

  const result = await searchOsmPlaces('library');
  expect(result.networkUnavailable).toBe(false);
  expect(result.places.map(({ name }) => name)).toEqual(['Central Library', 'Campus research library']);
  expect(result.places[1]).toMatchObject({ lat: campusCenter.lat + .0002, lng: campusCenter.lng - .00014 });
  expect(await searchOsmPlaces('Library')).toEqual(result);
  expect(fetch).toHaveBeenCalledOnce();
  const url = new URL(String(fetch.mock.calls[0]?.[0]));
  expect(url.hostname).toBe('photon.komoot.io');
  expect(url.searchParams.get('bbox')?.split(',')).toHaveLength(4);
  expect(url.searchParams.get('q')).toBe('library');
});
