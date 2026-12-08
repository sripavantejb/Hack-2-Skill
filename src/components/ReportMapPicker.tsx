import { MapPin, Search } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { isOnCampus, publicCampusZone } from '../domain/campus';
import type { CampusLocation, Point } from '../domain/types';
import { directionsUrl, searchCampusPlaces } from '../services/maps';
import type { SearchPlace } from '../services/maps';
import { MapView, usingGoogleMaps } from './MapView';
import { osmDirectionsUrl, searchOsmPlaces } from '../services/openStreetMap';

interface PickerProps {
  selected?: CampusLocation;
  route: readonly CampusLocation[];
  onSelect: (location: CampusLocation) => void;
}

/** Lets a reporter choose a map pin or a Google Places result without changing the landmark fallback. */
export function ReportMapPicker({ selected, route, onSelect }: PickerProps): ReactElement {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchPlace[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [searched, setSearched] = useState(false);
  const request = useRef(0);
  const path = useMemo(() => selected ? [selected, ...route] : [], [selected, route]);
  const pins = useMemo(() => [
    ...path.map((place, index) => ({ ...place, id: `selected-${index}` })), ...results,
  ], [path, results]);

  function choose(location: CampusLocation): void {
    const point = { name: location.name, lat: location.lat, lng: location.lng };
    onSelect(point);
    setStatus(`${point.name} selected.`);
  }
  function drop(point: Point): void {
    if (!isOnCampus(point)) {
      setStatus('Choose a point inside the campus boundary.');
      return;
    }
    choose({ ...point, name: `Near ${publicCampusZone(point).name}` });
  }
  async function search(): Promise<void> {
    const current = ++request.current;
    setSearched(false);
    setResults([]);
    if (query.trim().length < 2) { setStatus('Enter at least two characters.'); return; }
    setBusy(true);
    setStatus('Searching campus places…');
    try {
      const { places, networkUnavailable } = usingGoogleMaps()
        ? { places: await searchCampusPlaces(query), networkUnavailable: false }
        : await searchOsmPlaces(query);
      if (current !== request.current) return;
      setResults(places);
      setSearched(true);
      setStatus(networkUnavailable
        ? 'Online place search is unavailable. Saved campus landmarks are still shown when they match.'
        : places.length ? `${places.length} campus places found.` : 'No places found in the campus area.');
    } catch {
      if (current === request.current) setStatus('Place search is unavailable. Select a landmark or use the map.');
    } finally {
      if (current === request.current) setBusy(false);
    }
  }

  const end = path.at(-1);
  const start = path.length > 1 ? selected : undefined;
  return <div className="report-map-picker">
    <div className="map-controls">
      <label className="grow">Search campus places
        <input value={query} maxLength={100} placeholder="e.g. library or café"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') { event.preventDefault(); if (!busy) void search(); }
          }} />
      </label>
      <button type="button" className="button button-neutral" disabled={busy} onClick={() => { void search(); }}>
        <Search size={17} aria-hidden="true" />Find places
      </button>
    </div>
    <p className="hint">Search for a campus place or tap the map to drop a pin.</p>
    <MapView pins={pins} route={path} onPick={drop} label="Campus location map" />
    {status && <p role="status">{status}</p>}
    {searched && results.length > 0 && <div>
      <ul className="place-results">{results.map((place) => <li key={place.id}>
        <button className="button button-neutral" type="button" onClick={() => choose(place)}>
          <MapPin size={15} aria-hidden="true" />{place.name}
        </button>
      </li>)}</ul>
      <p className="hint">{usingGoogleMaps() ? 'Place results from Google Maps' : 'Saved landmarks and OpenStreetMap places'}</p>
    </div>}
    {end && <a className="outbound-link"
      href={usingGoogleMaps() ? directionsUrl(end, start, path.slice(1, -1)) : osmDirectionsUrl(end, start)}
      target="_blank" rel="noreferrer">{start ? (path.length > 2 && !usingGoogleMaps() ? 'Open walking directions from first to last stop' : 'Open walking directions') : 'Open selected place'} in {usingGoogleMaps() ? 'Google Maps' : 'OpenStreetMap'}</a>}
  </div>;
}
