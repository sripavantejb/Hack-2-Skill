import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { ReactElement } from 'react';
import { campusLocations, config } from '../config';
import type { CampusLocation } from '../domain/types';
import { useRepository } from '../hooks/useCases';
import { campusInputTime } from '../pages/reportFields';
import type { FieldErrors } from '../pages/reportFields';
import { FormField } from './FormField';
import { ReportPlaceField } from './ReportPlaceField';
import type { ReportPlace } from './ReportPlaceField';

interface Props {
  isLost: boolean;
  active: boolean;
  errors: FieldErrors;
  selected?: ReportPlace;
  onSelect: (place: ReportPlace) => void;
  useRange: boolean;
  onRange: (range: boolean) => void;
  route: CampusLocation[];
  onRoute: (route: CampusLocation[]) => void;
}

const stops = Object.entries(campusLocations);
const stopLimit = 3;

/** Groups location, time, and natural-language day-route parsing without exposing private coordinates. */
export function ReportIncidentStep({ isLost, active, errors, selected, onSelect, useRange, onRange, route, onRoute }: Props): ReactElement {
  const { parseItinerary } = useRepository();
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [foundAt, setFoundAt] = useState('');
  const [nextStop, setNextStop] = useState('');
  const [dayNotes, setDayNotes] = useState('');
  const [dayStatus, setDayStatus] = useState('');
  const [parsing, setParsing] = useState(false);

  function addStop(): void {
    const point = stops.find(([id]) => id === nextStop)?.[1];
    if (point && route.length < stopLimit && !route.includes(point) && point !== selected?.point) {
      onRoute([...route, point]);
      setNextStop('');
    }
  }

  async function mapDay(): Promise<void> {
    if (!parseItinerary || dayNotes.trim().length < 3) {
      setDayStatus('Describe at least one campus stop (e.g. "library at 10, cafeteria at 1").');
      return;
    }
    setParsing(true);
    setDayStatus('Mapping your campus stops…');
    try {
      const parsed = await parseItinerary(dayNotes);
      if (parsed.length === 0) {
        setDayStatus('No recognized campus landmarks found. Select stops manually below.');
        return;
      }
      const first = parsed[0]?.location;
      const rest = parsed.slice(1, 1 + stopLimit).map((item) => item.location);
      if (first && !selected) onSelect({ point: first, source: 'landmark' });
      onRoute(selected ? parsed.slice(0, stopLimit).map((item) => item.location).filter((p) => p.name !== selected.point.name) : rest);
      setDayStatus(`Mapped ${parsed.map((item) => `${item.place} (${item.approxTime})`).join(' → ')}.`);
    } catch {
      setDayStatus('Could not map your notes automatically. Choose stops below.');
    } finally {
      setParsing(false);
    }
  }

  return <>
    <ReportPlaceField active={active} label={isLost ? 'Last known location' : 'Found at'}
      selected={selected} route={route} error={errors.location} onSelect={onSelect} />
    <div className="intake-time">
      {isLost ? <>
        <label className="intake-toggle"><input type="checkbox" checked={useRange}
          onChange={(event) => onRange(event.target.checked)} />I only know a time range</label>
        <div className="intake-fields">
          <FormField name="start" label={`${useRange ? 'Earliest possible time' : 'Last seen date and time'} (${config.timeZoneLabel})`} error={errors.start}>
            {(props) => <input {...props} type="datetime-local" value={start} onChange={(event) => setStart(event.target.value)} required />}
          </FormField>
          {useRange && <FormField name="end" label={`Latest possible time (${config.timeZoneLabel})`} error={errors.end}>
            {(props) => <input {...props} type="datetime-local" value={end} onChange={(event) => setEnd(event.target.value)} required />}
          </FormField>}
        </div>
      </> : <div className="intake-time-row">
        <FormField name="foundAt" label={`Date and time found (${config.timeZoneLabel})`} error={errors.foundAt}>
          {(props) => <input {...props} type="datetime-local" required value={foundAt} onChange={(event) => setFoundAt(event.target.value)} />}
        </FormField>
        <button type="button" className="button button-neutral" onClick={() => setFoundAt(campusInputTime(Date.now()))}>Use current time</button>
      </div>}
    </div>
    {isLost && <details className="intake-route" open={errors.route || dayStatus ? true : undefined}>
      <summary>Add route stops <span>Optional</span></summary>
      <p className="hint">Where did you go that day? Type your stops in plain language or pick up to three below.</p>
      {parseItinerary && <div className="itinerary-box">
        <label htmlFor="day-notes">Describe your day</label>
        <div className="intake-time-row">
          <input id="day-notes" value={dayNotes} maxLength={500} placeholder="e.g. library at 10, cafeteria around 1, 4pm north gate"
            onChange={(event) => setDayNotes(event.target.value)} />
          <button type="button" className="button button-neutral" disabled={parsing} onClick={() => { void mapDay(); }}>
            <Sparkles size={15} aria-hidden="true" />{parsing ? 'Mapping…' : 'Map my day'}
          </button>
        </div>
        {dayStatus && <p className="hint" role="status">{dayStatus}</p>}
      </div>}
      <div className="intake-time-row">
        <FormField name="route" label="Next stop on your route" error={errors.route}>
          {(props) => <select {...props} value={nextStop} onChange={(event) => setNextStop(event.target.value)} disabled={route.length >= stopLimit}>
            <option value="">Choose a stop</option>
            {stops.filter(([, point]) => !route.includes(point) && point !== selected?.point)
              .map(([id, place]) => <option key={id} value={id}>{place.name}</option>)}
          </select>}
        </FormField>
        <button type="button" className="button button-neutral" disabled={!nextStop || route.length >= stopLimit}
          onClick={addStop}>Add stop</button>
      </div>
      {route.length > 0 && <ol className="selected-route">{route.map((stop, index) => <li key={stop.name}>
        <span>{stop.name}</span><button type="button" className="button button-neutral"
          onClick={() => onRoute(route.filter((_, position) => index !== position))}>Remove {stop.name}</button>
      </li>)}</ol>}
    </details>}
  </>;
}
