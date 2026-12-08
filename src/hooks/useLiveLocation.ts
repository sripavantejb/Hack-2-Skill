import { useEffect, useRef, useState } from 'react';
import { isOnCampus } from '../domain/campus';
import type { Point } from '../domain/types';

export interface LiveFix extends Point { accuracy: number; timestamp: number }
const MAX_REPORT_AGE = 45_000;
const MAX_REPORT_ACCURACY = 150;

const failures: Record<number, string> = {
  1: 'Location access was denied. You can still choose a place or drop a pin.',
  2: 'Your device could not find its location. You can still drop a pin.',
  3: 'Getting a GPS fix is taking longer than expected. Move somewhere with a clearer signal.',
};

/** Checks freshness, accuracy and the campus boundary before a GPS fix can be filed on a report. */
export function canFileLiveFix(fix: LiveFix | undefined, now = Date.now()): fix is LiveFix {
  return Boolean(fix && Number.isFinite(fix.accuracy) && fix.accuracy > 0 && fix.accuracy <= MAX_REPORT_ACCURACY
    && fix.timestamp <= now && now - fix.timestamp <= MAX_REPORT_AGE && isOnCampus(fix));
}

/** Starts device geolocation only after an explicit action and stops it on request or unmount. */
export function useLiveLocation(): {
  active: boolean; fix: LiveFix | undefined; status: string; start: () => void; stop: () => void;
} {
  const watch = useRef<number>();
  const generation = useRef(0);
  const [active, setActive] = useState(false);
  const [fix, setFix] = useState<LiveFix>();
  const [status, setStatus] = useState('');

  function release(): void {
    generation.current += 1;
    if (watch.current !== undefined) navigator.geolocation.clearWatch(watch.current);
    watch.current = undefined;
  }
  useEffect(() => release, []);

  function start(): void {
    if (watch.current !== undefined) return;
    if (!navigator.geolocation || window.isSecureContext === false) {
      setStatus('Device location needs HTTPS or localhost and a browser with geolocation.');
      return;
    }
    const current = ++generation.current;
    setActive(true);
    setFix(undefined);
    setStatus('Waiting for your device location…');
    try {
      watch.current = navigator.geolocation.watchPosition(({ coords, timestamp }) => {
        if (generation.current !== current) return;
        const point = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy, timestamp };
        if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng) || !Number.isFinite(point.accuracy)
          || !Number.isFinite(point.timestamp) || point.accuracy <= 0) return;
        setFix((old) => !old || timestamp >= old.timestamp ? point : old);
        setStatus(isOnCampus(point)
          ? `Location available, accurate to about ${Math.round(point.accuracy)} metres.`
          : 'You are outside the campus reporting area. Choose a campus place instead.');
      }, ({ code }) => {
        if (generation.current !== current) return;
        setFix(undefined);
        setStatus(failures[code] ?? 'Location is unavailable.');
        if (code === 1) {
          release();
          setActive(false);
        }
      }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15_000 });
    } catch {
      release();
      setActive(false);
      setStatus('Location access could not start. You can still drop a pin.');
    }
  }
  function stop(): void {
    release();
    setFix(undefined);
    setActive(false);
    setStatus('Live location stopped.');
  }
  return { active, fix, status, start, stop };
}
