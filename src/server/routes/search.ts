import { Router } from 'express';
import type * as express from 'express';
import { z } from 'zod';
import { webSearchInput, webSearchResult } from '../../domain/webSearch';
import type { WebSearchResult } from '../../domain/webSearch';
import type { RequestWithUser } from '../middleware/auth';

const emptyQuery = z.object({}).strict();

/** Mounts grounded web search route isolated from private case data. */
export function createSearchRouter(options: {
  search?: (query: string) => Promise<WebSearchResult>;
  requireAuth: express.RequestHandler;
  searchLimiter: express.RequestHandler;
}): Router {
  const router = Router();
  router.post('/web-search', options.requireAuth, options.searchLimiter, async (req: RequestWithUser, res, next) => {
    try {
      emptyQuery.parse(req.query);
      if (!options.search) {
        res.status(503).json({ message: 'In-app search is unavailable.' });
        return;
      }
      const input = webSearchInput.safeParse(req.body);
      if (!input.success) {
        res.status(422).json({ message: 'Enter a query between 3 and 180 characters.' });
        return;
      }
      const result = await options.search(input.data.query);
      res.json(webSearchResult.parse(result));
    } catch {
      res.status(502).json({ message: 'Search could not find sources. You can continue on Google.' });
    }
  });
  return router;
}

