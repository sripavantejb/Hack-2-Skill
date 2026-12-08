import { useState } from 'react';
import type { ReactElement } from 'react';
import { campusLocations, config } from '../config';
import type { CampusLocation } from '../domain/types';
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

/** Groups the location, incident time, and optional route without exposing private coordinates. */
export function ReportIncidentStep({ isLost, active, errors, selected, onSelect, useRange, onRange, route, onRoute }: Props): ReactElement {
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [foundAt, setFoundAt] = useState('');
  const [nextStop, setNextStop] = useState('');

  function addStop(): void {
    const point = stops.find(([id]) => id === nextStop)?.[1];
    if (point && route.length < stopLimit && !route.includes(point) && point !== selected?.point) {
      onRoute([...route, point]);
      setNextStop('');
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
    {isLost && <details className="intake-route" open={errors.route ? true : undefined}>
      <summary>Add route stops <span>Optional</span></summary>
      <p className="hint">Add up to three campus places you visited after the last known location, in order.</p>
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
