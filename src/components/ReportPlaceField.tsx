import { Check, LocateFixed, Map, MapPin } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { campusLocations } from '../config';
import { isOnCampus, publicCampusZone } from '../domain/campus';
import type { CampusLocation } from '../domain/types';
import { canFileLiveFix } from '../hooks/useLiveLocation';
import { FormField } from './FormField';
import { ReportMapPicker } from './ReportMapPicker';

export interface ReportPlace {
  point: CampusLocation;
  source: 'landmark' | 'gps' | 'map';
  accuracy?: number;
}

const landmarks = Object.entries(campusLocations);
const landmarkById: Readonly<Record<string, CampusLocation>> = Object.fromEntries(landmarks);

/** Selects an incident location by campus landmark, a one-time GPS fix, or a map pin. */
export function ReportPlaceField({ label, selected, route, error, onSelect, active }: {
  label: string; selected?: ReportPlace; route: readonly CampusLocation[]; error?: string;
  onSelect: (place: ReportPlace) => void; active: boolean;
}): ReactElement {
  const [mode, setMode] = useState<'landmark' | 'map'>('landmark');
  const [status, setStatus] = useState('');
  const [locating, setLocating] = useState(false);
  const request = useRef(0);
  useEffect(() => {
    if (!active) {
      request.current += 1;
      setLocating(false);
      setStatus('');
    }
    return () => { request.current += 1; };
  }, [active]);

  function switchMode(next: 'landmark' | 'map'): void {
    request.current += 1;
    setLocating(false);
    setStatus('');
    setMode(next);
  }
  function locate(): void {
    const current = ++request.current;
    if (!navigator.geolocation || window.isSecureContext === false) {
      setStatus('Current location needs HTTPS or localhost. Choose a campus place or a map pin.');
      return;
    }
    setLocating(true);
    setStatus('Getting your current location…');
    try {
      navigator.geolocation.getCurrentPosition(({ coords, timestamp }) => {
        if (current !== request.current) return;
        setLocating(false);
        const fix = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy, timestamp };
        if (!isOnCampus(fix)) {
          setStatus('You’re outside the campus reporting area. Choose where the item was on campus.');
          return;
        }
        if (!canFileLiveFix(fix)) {
          setStatus('Your position wasn’t precise enough. Try again or choose a map pin.');
          return;
        }
        onSelect({ point: { name: 'Current device location', lat: fix.lat, lng: fix.lng }, source: 'gps', accuracy: fix.accuracy });
        setStatus('Current location selected for this report.');
      }, ({ code }) => {
        if (current !== request.current) return;
        setLocating(false);
        setStatus(code === 1 ? 'Location permission was denied. Choose a campus place or a map pin.'
          : 'A current position isn’t available. Try again or choose a campus place.');
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 12_000 });
    } catch {
      setLocating(false);
      setStatus('Current location isn’t available. Choose a campus place or a map pin.');
    }
  }
  const chosenId = selected?.source === 'landmark' ? landmarks.find(([, point]) => point === selected.point)?.[0] : '';
  return <section className="intake-place" aria-label="Choose report location">
    <p className="location-guidance">Use current location when you’re where the item was lost or found.</p>
    <div className="location-actions">
      <button className="button location-gps" type="button" onClick={locate} disabled={locating}>
        <LocateFixed size={18} aria-hidden="true" />{locating ? 'Getting location…' : 'Use current location'}
      </button>
      <button className="button button-neutral" type="button" aria-expanded={mode === 'map'}
        onClick={() => switchMode(mode === 'map' ? 'landmark' : 'map')}>
        {mode === 'map' ? <MapPin size={17} aria-hidden="true" /> : <Map size={17} aria-hidden="true" />}
        {mode === 'map' ? 'Choose a campus place' : 'Pick on map'}
      </button>
    </div>
    {status && <p className="location-feedback" role="status">{status}</p>}
    {mode === 'landmark' ? <FormField name="location" label={label} error={error}>
      {(props) => <select {...props} value={chosenId ?? ''} onChange={(event) => {
        const name = event.target.value;
        if (Object.hasOwn(landmarkById, name)) {
          const point = landmarkById[name];
          if (point) {
            switchMode('landmark');
            onSelect({ point, source: 'landmark' });
          }
        }
      }}>
        <option value="" disabled>{selected ? 'Choose a different campus place' : 'Choose a campus place'}</option>
        {landmarks.map(([id, place]) => <option key={id} value={id}>{place.name}</option>)}
      </select>}
    </FormField> : <div id="location" tabIndex={-1}>
      {error && <p className="field-error">{error}</p>}
      {active && <ReportMapPicker selected={selected?.point} route={route} onSelect={(point) => {
        switchMode('map');
        onSelect({ point, source: 'map' });
      }} />}
    </div>}
    {selected && <div className="location-confirmation" data-source={selected.source}>
      <Check size={17} aria-hidden="true" />
      <div><strong>{selected.source === 'gps' ? `Near ${publicCampusZone(selected.point).name}` : selected.point.name}</strong>
        <p>{selected.source === 'gps' ? `Current location · ±${Math.round(selected.accuracy ?? 0)} m`
          : selected.source === 'map' ? 'Map point selected' : 'Campus place selected'}</p></div>
    </div>}
  </section>;
}
