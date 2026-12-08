import { publicClientConfigSchema } from '../../domain/clientConfig';
import type { PublicClientConfig } from '../../domain/clientConfig';

const browserKey = /^[A-Za-z0-9_-]{20,100}$/;

function text(value: string | undefined, max: number): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed.length > max) return undefined;
  return trimmed;
}

/** Reads only the public Maps browser settings from the process environment. */
export function readPublicClientConfig(env: NodeJS.ProcessEnv = process.env): PublicClientConfig {
  const provider = env.MAP_PROVIDER === 'google' ? 'google' : 'osm';
  const mapsKey = text(env.GOOGLE_MAPS_BROWSER_KEY, 200);
  return publicClientConfigSchema.parse({
    maps: {
      provider,
      browserKey: provider === 'google' && mapsKey && browserKey.test(mapsKey) ? mapsKey : '',
    },
  });
}
