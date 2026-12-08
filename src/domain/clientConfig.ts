import { z } from 'zod';

/** Public browser settings. Server secrets and sign-in config are not part of this schema. */
export const publicClientConfigSchema = z.object({
  maps: z.object({
    provider: z.enum(['google', 'osm']),
    browserKey: z.string().trim().max(200),
  }).strict(),
}).strict();

export type PublicClientConfig = z.infer<typeof publicClientConfigSchema>;
