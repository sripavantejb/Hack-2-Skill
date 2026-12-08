import { MapPin } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { campusLocations } from '../config';
import { MapView, usingGoogleMaps } from '../components/MapView';
import { LiveLocationControls } from '../components/LiveLocationControls';
import { canFileLiveFix, useLiveLocation } from '../hooks/useLiveLocation';
import { osmDirectionsUrl } from '../services/openStreetMap';
import { useCases } from '../hooks/useCases';
import { directionsUrl } from '../services/maps';

const landmarks = Object.entries(campusLocations);
const filters = ['all', 'lost', 'found'] as const;
type Filter = typeof filters[number];

/** Displays coarse campus hotspots and an accessible directory of the same counts. */
export function PrecinctMap(): ReactElement {
  const { cases } = useCases();
  const [filter, setFilter] = useState<Filter>('all');
  const [density, setDensity] = useState(true);
  const [follow, setFollow] = useState(true);
  const location = useLiveLocation();
  const origin = canFileLiveFix(location.fix) ? location.fix : undefined;
  const pins = useMemo(() => {
    const counts = new Map<string, number>();
    for (const report of cases) {
      if (report.phase && report.phase !== 'complete') continue;
      if (filter !== 'all' && report.kind !== filter) continue;
      counts.set(report.location, (counts.get(report.location) ?? 0) + 1);
    }
    return landmarks.map(([id, location]) => ({ id, ...location, count: counts.get(location.name) ?? 0 }));
  }, [cases, filter]);
  return <div className="detail-page">
    <header className="detail-head">
      <span className="object-icon"><MapPin size={24} aria-hidden="true" /></span>
      <h1>Campus map</h1>
      <p>Browse campus hotspots and get walking directions to nearby landmarks.</p>
    </header>
    <div className="map-controls">
      <label>Show reports
        <select value={filter} onChange={(event) => {
          const selected = filters.find((type) => type === event.target.value);
          if (selected) setFilter(selected);
        }}>
          <option value="all">Lost and found</option><option value="lost">Lost only</option><option value="found">Found only</option>
        </select>
      </label>
      <label className="map-toggle"><input type="checkbox" checked={density} onChange={(event) => setDensity(event.target.checked)} />Show density</label>
    </div>
    <LiveLocationControls location={location} follow={follow} onFollow={setFollow} />
    <MapView pins={pins} density={density} label="Campus incident map" fix={location.fix} follow={location.active && follow} />
    <section aria-labelledby="landmarks-title" className="map-directory">
      <h2 id="landmarks-title">Campus locations</h2>
      <ul>{pins.map((pin) => <li key={pin.id}>
        <span><strong>{pin.name}</strong><small>{pin.count} {pin.count === 1 ? 'report' : 'reports'}</small></span>
        <a className="outbound-link" href={usingGoogleMaps() ? directionsUrl(pin, origin) : osmDirectionsUrl(pin, origin)}
          target="_blank" rel="noreferrer"
          aria-label={`${origin || usingGoogleMaps() ? 'Walking directions to' : 'Open map for'} ${pin.name}`}>
          {origin || usingGoogleMaps() ? 'Directions' : 'Open map'}</a>
      </li>)}</ul>
    </section>
    {!usingGoogleMaps() && <a className="outbound-link" href="https://www.openstreetmap.org/fixthemap"
      target="_blank" rel="noreferrer">Report a map issue</a>}
  </div>;
}
