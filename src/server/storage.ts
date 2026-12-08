import type { Storage } from 'firebase-admin/storage';

const SIGNED_URL_TTL_MS = 5 * 60_000;

export interface ImageStorage {
  readonly kind: 'memory' | 'gcs';
  saveOriginal(foundId: string, png: Buffer): Promise<void>;
  saveRedacted(foundId: string, png: Buffer): Promise<void>;
  getRedactedBytes(foundId: string): Promise<Buffer | undefined>;
  getSignedRedactedUrl(foundId: string): Promise<string | undefined>;
}

/** Stores original uploads privately and redacted PNGs in memory for tests and local runs. */
export function createMemoryImageStorage(): ImageStorage {
  const originals = new Map<string, Buffer>();
  const redacted = new Map<string, Buffer>();
  return {
    kind: 'memory',
    saveOriginal: async (foundId, png) => { originals.set(foundId, Buffer.from(png)); },
    saveRedacted: async (foundId, png) => { redacted.set(foundId, Buffer.from(png)); },
    getRedactedBytes: async (foundId) => redacted.get(foundId),
    getSignedRedactedUrl: async () => undefined,
  };
}

/** Stores original uploads privately and serves redacted evidence via short-lived GCS signed URLs. */
export function createCloudImageStorage(storage: Storage, bucketName?: string): ImageStorage {
  const bucket = bucketName ? storage.bucket(bucketName) : storage.bucket();
  return {
    kind: 'gcs',
    saveOriginal: async (foundId, png) => {
      await bucket.file(`private/originals/${foundId}.png`).save(png, {
        contentType: 'image/png',
        resumable: false,
        metadata: { cacheControl: 'private, no-store' },
      });
    },
    saveRedacted: async (foundId, png) => {
      await bucket.file(`redacted/${foundId}.png`).save(png, {
        contentType: 'image/png',
        resumable: false,
        metadata: { cacheControl: 'private, max-age=300' },
      });
    },
    getRedactedBytes: async () => undefined,
    getSignedRedactedUrl: async (foundId) => {
      const file = bucket.file(`redacted/${foundId}.png`);
      const [exists] = await file.exists();
      if (!exists) return undefined;
      const [url] = await file.getSignedUrl({
        version: 'v4',
        action: 'read',
        expires: Date.now() + SIGNED_URL_TTL_MS,
      });
      return url;
    },
  };
}

