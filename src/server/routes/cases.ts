import { Router } from 'express';
import { z } from 'zod';
import type { CaseService } from '../caseService';
import type { RequestWithUser } from '../middleware/auth';

const evidenceParams = z.object({ id: z.string().regex(/^[a-z0-9-]{1,80}$/) }).strict();
const emptyQuery = z.object({}).strict();

/** Mounts case snapshot, report submission, and evidence image routes. */
export function createCasesRouter(options: {
  service: CaseService;
  requireAuth: (req: RequestWithUser, res: express.Response, next: express.NextFunction) => void;
  submitLimiter: express.RequestHandler;
  webSearchEnabled: boolean;
}): Router {
  const router = Router();

  router.get('/cases', (req: RequestWithUser, res, next) => {
    try {
      emptyQuery.parse(req.query);
      if (!req.user) {
        res.status(401).json({ message: 'Google sign-in is required.' });
        return;
      }
      res.json({ ...options.service.snapshot(req.user.uid), webSearchEnabled: options.webSearchEnabled });
    } catch (err) {
      next(err);
    }
  });

  router.post('/cases', options.requireAuth, options.submitLimiter, (req: RequestWithUser, res, next) => {
    try {
      emptyQuery.parse(req.query);
      res.status(202).json(options.service.submit(req.user?.uid ?? '', req.body));
    } catch (err) {
      next(err);
    }
  });

  router.get('/evidence/:id', async (req: RequestWithUser, res, next) => {
    try {
      emptyQuery.parse(req.query);
      const parsed = evidenceParams.safeParse(req.params);
      if (!parsed.success) {
        res.status(404).json({ message: 'Evidence is unavailable.' });
        return;
      }
      const evidence = await options.service.publicEvidence(parsed.data.id);
      if (evidence.signedUrl) {
        res.setHeader('Cache-Control', 'no-store');
        res.redirect(302, evidence.signedUrl);
        return;
      }
      if (!evidence.bytes) {
        res.status(404).json({ message: 'Evidence is unavailable.' });
        return;
      }
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.send(evidence.bytes);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

import type * as express from 'express';

