import { z } from 'zod';

export const webSearchInput = z.object({ query: z.string().trim().min(3).max(180) }).strict();
export const sourceSchema = z.object({
  title: z.string().trim().min(1).max(180),
  url: z.string().max(1800).url().refine((value) => {
    const { protocol, username, password } = new URL(value);
    return protocol === 'https:' && !username && !password;
  }),
}).strict();
export const webSearchResult = z.object({
  answer: z.string().trim().min(1).max(2400), sources: z.array(sourceSchema).min(1).max(8),
  suggestionsMarkup: z.string().max(16000).optional(),
}).strict();
export type WebSearchResult = z.infer<typeof webSearchResult>;

/** Builds a direct search URL for an explicitly entered public query. */
export function googleSearchUrl(query: string): string {
  const url = new URL('https://www.google.com/search');
  url.searchParams.set('q', query.trim());
  return url.toString();
}
