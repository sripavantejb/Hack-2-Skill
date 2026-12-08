import type { ComponentProps, ReactElement } from 'react';
import { mapsConfig, prefersGoogleMap } from '../config';
import { CampusMap } from './CampusMap';
import { GoogleCampusMap } from './GoogleCampusMap';

/** Reports whether the current public config can load Google Maps. */
export function usingGoogleMaps(): boolean {
  return prefersGoogleMap() && Boolean(mapsConfig.key);
}

/** Selects the map provider, keeping OpenStreetMap as the credential-free default. */
export function MapView(props: ComponentProps<typeof CampusMap>): ReactElement {
  return usingGoogleMaps() ? <GoogleCampusMap {...props} /> : <CampusMap {...props} />;
}
