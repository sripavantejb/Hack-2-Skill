import type { PublicClientConfig } from '../domain/clientConfig';

interface RuntimePublicConfig {
  firebase: PublicClientConfig['firebase'];
  mapsProvider: 'google' | 'osm';
  mapsBrowserKey: string;
}

const runtime: RuntimePublicConfig = {
  firebase: null,
  mapsProvider: 'osm',
  mapsBrowserKey: '',
};

/** Stores the public config fetched from the server before the first render. */
export function applyPublicClientConfig(config: PublicClientConfig): void {
  runtime.firebase = config.firebase;
  runtime.mapsProvider = config.maps.provider;
  runtime.mapsBrowserKey = config.maps.browserKey;
}

/** Returns the public config currently applied in this browser session. */
export function readRuntimePublicConfig(): RuntimePublicConfig {
  return runtime;
}
