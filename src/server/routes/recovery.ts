import { Router } from 'express';
import type * as express from 'express';
import { z } from 'zod';
import { recoveryView } from '../../domain/recovery';
import type { CaseService } from '../caseService';
import type { RequestWithUser } from '../middleware/auth';

const emptyQuery = z.object({}).strict();

/** Mounts ownership challenge, verification, pickup issuance, and confirmation routes. */
export function createRecoveryRouter(options: {
  service: CaseService;
  requireAuth: express.RequestHandler;
  claimLimiter: express.RequestHandler;
}): Router {
  const router = Router();
  router.post('/recovery', options.requireAuth, options.claimLimiter, async (req: RequestWithUser, res, next) => {
    try {
      emptyQuery.parse(req.query);
      const view = await options.service.recover(req.user?.uid ?? '', req.body);
      res.json(recoveryView.parse(view));
    } catch (err) {
      next(err);
    }
  });
  return router;
}

