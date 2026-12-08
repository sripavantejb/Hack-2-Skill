import { publicClientConfigSchema } from '../../domain/clientConfig';
import type { PublicClientConfig } from '../../domain/clientConfig';

const browserKey = /^[A-Za-z0-9_-]{20,100}$/;

function text(value: string | undefined, max: number): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed.length > max) return undefined;
  return trimmed;
}

/** Reads only public Firebase web and Maps browser settings from the process environment. */
export function readPublicClientConfig(env: NodeJS.ProcessEnv = process.env): PublicClientConfig {
  const apiKey = text(env.FIREBASE_WEB_API_KEY, 200);
  const authDomain = text(env.FIREBASE_AUTH_DOMAIN, 200);
  const projectId = text(env.FIREBASE_PROJECT_ID, 80);
  const appId = text(env.FIREBASE_APP_ID, 120);
  const firebase = apiKey && authDomain && projectId && appId
    ? { apiKey, authDomain, projectId, appId }
    : null;
  const provider = env.MAP_PROVIDER === 'google' ? 'google' : 'osm';
  const mapsKey = text(env.GOOGLE_MAPS_BROWSER_KEY, 200);
  return publicClientConfigSchema.parse({
    firebase,
    maps: {
      provider,
      browserKey: provider === 'google' && mapsKey && browserKey.test(mapsKey) ? mapsKey : '',
    },
  });
}
