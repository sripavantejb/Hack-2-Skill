import { SecretManagerServiceClient } from '@google-cloud/secret-manager';
import { log } from '../logger';

const SECRET_NAMES = new Map<string, string>([
  ['GEMINI_API_KEY', 'gemini-api-key'],
  ['FIREBASE_SERVICE_ACCOUNT', 'firebase-service-account'],
  ['SESSION_SECRET', 'session-secret'],
  ['ADMIN_KEY', 'admin-key'],
]);

let client: SecretManagerServiceClient | undefined;

function getClient(): SecretManagerServiceClient {
  client ??= new SecretManagerServiceClient();
  return client;
}

/** Reads a secret from `process.env`, falling back to GCP Secret Manager in production. */
export async function loadSecret(envKey: string, env: NodeJS.ProcessEnv = process.env): Promise<string | undefined> {
  const direct = env[envKey]?.trim();
  if (direct) return direct;
  const project = env.GOOGLE_CLOUD_PROJECT ?? env.GCP_PROJECT ?? env.FIREBASE_PROJECT_ID;
  if (env.NODE_ENV !== 'production' || !project) return undefined;
  const secretId = SECRET_NAMES.get(envKey) ?? envKey.toLowerCase().replace(/_/g, '-');
  try {
    const [version] = await getClient().accessSecretVersion({
      name: `projects/${project}/secrets/${secretId}/versions/latest`,
    });
    const raw = version.payload?.data;
    if (!raw) return undefined;
    const text = (typeof raw === 'string' ? raw : Buffer.from(raw).toString('utf8')).trim();
    return text || undefined;
  } catch {
    log('WARNING', 'Secret lookup skipped or unavailable', { envKey });
    return undefined;
  }
}

