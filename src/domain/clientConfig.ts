import { z } from 'zod';

const publicText = (max: number): z.ZodString => z.string().trim().min(1).max(max);

/** Public browser settings. Server secrets are not part of this schema. */
export const publicClientConfigSchema = z.object({
  firebase: z.object({
    apiKey: publicText(200),
    authDomain: publicText(200),
    projectId: publicText(80),
    appId: publicText(120),
  }).strict().nullable(),
  maps: z.object({
    provider: z.enum(['google', 'osm']),
    browserKey: z.string().trim().max(200),
  }).strict(),
}).strict();

export type PublicClientConfig = z.infer<typeof publicClientConfigSchema>;
