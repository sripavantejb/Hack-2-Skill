import { Router } from 'express';
import type * as express from 'express';
import { z } from 'zod';
import { itineraryInputSchema, itineraryStopSchema } from '../../domain/schemas';
import type { ItineraryStop } from '../../domain/types';
import type { RequestWithUser } from '../middleware/auth';

const emptyQuery = z.object({}).strict();

/** Mounts natural-language campus itinerary parsing route. */
export function createItineraryRouter(options: {
  parseItinerary?: (notes: string) => Promise<ItineraryStop[]>;
  requireAuth: express.RequestHandler;
  itineraryLimiter: express.RequestHandler;
}): Router {
  const router = Router();
  router.post('/itinerary', options.requireAuth, options.itineraryLimiter, async (req: RequestWithUser, res, next) => {
    try {
      emptyQuery.parse(req.query);
      if (!options.parseItinerary) {
        res.status(503).json({ message: 'Itinerary parser is unavailable.' });
        return;
      }
      const input = itineraryInputSchema.safeParse(req.body);
      if (!input.success) {
        res.status(422).json({ message: 'Describe your stops in 3 to 500 characters.' });
        return;
      }
      const stops = await options.parseItinerary(input.data.notes);
      res.json({ stops: stops.map((stop) => itineraryStopSchema.parse(stop)) });
    } catch (err) {
      next(err);
    }
  });
  return router;
}

