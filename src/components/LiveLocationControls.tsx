import { LocateFixed } from 'lucide-react';
import type { ReactElement } from 'react';
import type { useLiveLocation } from '../hooks/useLiveLocation';

/** Provides an explicit location-permission trigger and a visible stop control. */
export function LiveLocationControls({ location, follow, onFollow }: {
  location: ReturnType<typeof useLiveLocation>;
  follow: boolean;
  onFollow: (enabled: boolean) => void;
}): ReactElement {
  return <div className="live-controls">
    <button type="button" className="button button-neutral" aria-pressed={location.active}
      onClick={() => {
        if (location.active) location.stop();
        else { onFollow(true); location.start(); }
      }}>
      <LocateFixed size={16} aria-hidden="true" />{location.active ? 'Stop live location' : 'Show my live location'}
    </button>
    {location.active && <label className="map-toggle">
      <input type="checkbox" checked={follow} onChange={(event) => onFollow(event.target.checked)} />Follow my position
    </label>}
    {location.status && <p role="status">{location.status}</p>}
    {location.active && <p className="hint">Live position stays on this page. Selecting a report location or opening directions uses the chosen point.</p>}
  </div>;
}
