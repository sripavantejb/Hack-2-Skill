import { Router } from 'express';
import type * as express from 'express';
import { z } from 'zod';
import { precinctSchema } from '../../services/caseSnapshot';
import type { CaseService } from '../caseService';
import type { RequestWithUser } from '../middleware/auth';

const emptyQuery = z.object({}).strict();

/** Mounts role-restricted admin analytics, unclaimed donations, and suspicious claims audit route. */
export function createPrecinctRouter(options: {
  service: CaseService;
  requireAuth: express.RequestHandler;
  requireAdmin: express.RequestHandler;
}): Router {
  const router = Router();
  router.get('/precinct', options.requireAuth, options.requireAdmin, async (req: RequestWithUser, res, next) => {
    try {
      emptyQuery.parse(req.query);
      res.json(precinctSchema.parse(await options.service.precinct()));
    } catch (err) {
      next(err);
    }
  });
  return router;
}

