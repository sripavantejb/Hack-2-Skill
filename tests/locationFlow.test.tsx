import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../src/App';
import { campusCenter } from '../src/config';
import type { Point } from '../src/domain/types';
import { canFileLiveFix, useLiveLocation } from '../src/hooks/useLiveLocation';
import { createMemoryRepository } from '../src/services/memoryRepository';
import { osmDirectionsUrl } from '../src/services/openStreetMap';

vi.mock('../src/components/CampusMap', () => ({
  CampusMap: ({ onPick }: { onPick?: (point: Point) => void }) => (
    <button type="button" onClick={() => onPick?.({ lat: campusCenter.lat + .0001, lng: campusCenter.lng })}>Test map pin</button>
  ),
}));

const previousGeo = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
const previousSecure = Object.getOwnPropertyDescriptor(window, 'isSecureContext');
afterEach(() => {
  cleanup();
  if (previousGeo) Object.defineProperty(navigator, 'geolocation', previousGeo);
  else Reflect.deleteProperty(navigator, 'geolocation');
  if (previousSecure) Object.defineProperty(window, 'isSecureContext', previousSecure);
  else Reflect.deleteProperty(window, 'isSecureContext');
  vi.restoreAllMocks();
});

function simulateDevice() {
  let update: PositionCallback | undefined;
  let reportError: PositionErrorCallback | undefined;
  let settle: PositionCallback | undefined;
  let failOnce: PositionErrorCallback | undefined;
  const getCurrentPosition = vi.fn((callback: PositionCallback, failure: PositionErrorCallback) => {
    settle = callback;
    failOnce = failure;
  });
  const clearWatch = vi.fn();
  const watchPosition = vi.fn((callback: PositionCallback, failure: PositionErrorCallback) => {
    update = callback;
    reportError = failure;
    return 27;
  });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition, watchPosition, clearWatch } });
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
  return {
    getCurrentPosition, watchPosition, clearWatch,
    position(lat: number, lng: number, accuracy = 22): void {
      const data = {
        latitude: lat, longitude: lng, accuracy, altitude: null, altitudeAccuracy: null, heading: null, speed: null,
      };
      const coords = { ...data, toJSON: () => data };
      const timestamp = Date.now();
      const fix = { coords, timestamp, toJSON: () => ({ coords: data, timestamp }) };
      if (settle) {
        const callback = settle;
        settle = undefined;
        callback(fix);
      }
      update?.(fix);
    },
    deny(): void {
      const denial: GeolocationPositionError = { code: 1, message: '', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
      failOnce?.(denial);
      reportError?.(denial);
    },
  };
}

function enterItem(): void {
  fireEvent.change(screen.getByLabelText('Item name'), { target: { value: 'Campus water bottle' } });
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Other' } });
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'A blue water bottle with a carry loop.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue to location' }));
}

it('files only the explicitly requested GPS fix and previews it before submitting', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const device = simulateDevice();
  const assembled = createMemoryRepository();
  const submitFound = vi.spyOn(assembled, 'submitFound');
  render(<MemoryRouter initialEntries={['/report-found']}><App repository={assembled} /></MemoryRouter>);
  expect(device.getCurrentPosition).not.toHaveBeenCalled();
  enterItem();
  fireEvent.click(screen.getByRole('button', { name: 'Use current location' }));
  act(() => device.position(campusCenter.lat, campusCenter.lng, 500));
  expect(screen.getByText(/wasn’t precise enough/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Use current location' }));
  act(() => device.position(campusCenter.lat + 0.00012, campusCenter.lng - 0.00008));
  expect(screen.getByText('Near Central Library')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Use current time' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review report' }));
  expect(screen.getByRole('heading', { name: 'Review your report' })).toBeTruthy();
  expect(submitFound).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'File report' }));
  await waitFor(() => expect(submitFound).toHaveBeenCalledOnce());
  expect(submitFound.mock.calls[0]?.[0].location).toEqual({
    name: 'Current device location', lat: campusCenter.lat + 0.00012, lng: campusCenter.lng - 0.00008,
  });
  expect(device.watchPosition).not.toHaveBeenCalled();
  await screen.findByRole('heading', { name: 'Campus water bottle' });
  expect(screen.queryByText('Current device location')).toBeNull();
});

it('keeps a manual campus location after a rejected or outdated GPS attempt', () => {
  const device = simulateDevice();
  render(<MemoryRouter initialEntries={['/report-found']}><App repository={createMemoryRepository()} /></MemoryRouter>);
  enterItem();
  fireEvent.change(screen.getByLabelText('Found at'), { target: { value: 'sports' } });
  fireEvent.click(screen.getByRole('button', { name: 'Use current location' }));
  act(() => device.position(0, 0));
  expect(screen.getByText(/outside the campus reporting area/)).toBeTruthy();
  expect((screen.getByLabelText('Found at') as HTMLSelectElement).value).toBe('sports');
  fireEvent.click(screen.getByRole('button', { name: 'Use current location' }));
  fireEvent.change(screen.getByLabelText('Found at'), { target: { value: 'engineering' } });
  act(() => device.position(campusCenter.lat, campusCenter.lng));
  expect((screen.getByLabelText('Found at') as HTMLSelectElement).value).toBe('engineering');
  expect(screen.queryByText('Near Central Library')).toBeNull();
});

it('uses a manually placed map pin without requesting device permission', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const device = simulateDevice();
  const repository = createMemoryRepository();
  const submit = vi.spyOn(repository, 'submitFound');
  render(<MemoryRouter initialEntries={['/report-found']}><App repository={repository} /></MemoryRouter>);
  enterItem();
  fireEvent.click(screen.getByRole('button', { name: 'Pick on map' }));
  fireEvent.click(screen.getByRole('button', { name: 'Test map pin' }));
  expect(screen.getByText('Map point selected')).toBeTruthy();
  expect(device.getCurrentPosition).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Use current time' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review report' }));
  fireEvent.click(screen.getByRole('button', { name: 'File report' }));
  await waitFor(() => expect(submit).toHaveBeenCalledOnce());
  expect(submit.mock.calls[0]?.[0].location).toEqual({
    name: 'Near Central Library', lat: campusCenter.lat + .0001, lng: campusCenter.lng,
  });
});

it('stops the watch on a denial and leaves campus searching available', () => {
  const device = simulateDevice();
  function Harness() {
    const location = useLiveLocation();
    return <><button onClick={location.start}>Locate</button><p>{location.status}</p></>;
  }
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Locate' }));
  act(() => device.deny());
  expect(screen.getByText(/Location access was denied/)).toBeTruthy();
  expect(device.clearWatch).toHaveBeenCalledWith(27);
});

it('rejects stale or off-campus fixes and uses a real OSM walking directions URL', () => {
  const timestamp = Date.now();
  expect(canFileLiveFix({ ...campusCenter, accuracy: 20, timestamp })).toBe(true);
  expect(canFileLiveFix({ ...campusCenter, accuracy: 20, timestamp: timestamp - 60_000 })).toBe(false);
  expect(canFileLiveFix({ lat: 0, lng: 0, accuracy: 20, timestamp })).toBe(false);
  const route = new URL(osmDirectionsUrl(campusCenter, { lat: 17.445, lng: 78.349 }));
  expect(route.hostname).toBe('www.openstreetmap.org');
  expect(route.searchParams.get('engine')).toBe('fossgis_osrm_foot');
  expect(route.searchParams.get('route')).toBe('17.445000,78.349000;17.445480,78.351110');
});
