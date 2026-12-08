import { Router } from 'express';
import type * as express from 'express';
import { z } from 'zod';
import { precinctSchema } from '../../services/caseSnapshot';
import type { CaseService } from '../caseService';

const emptyQuery = z.object({}).strict();
const donateBody = z.object({ id: z.string().min(1).max(80) }).strict();

/** Mounts the public precinct dashboard and the keyed donation action. */
export function createPrecinctRouter(options: {
  service: CaseService;
  requireAdminKey: express.RequestHandler;
}): Router {
  const router = Router();
  router.get('/precinct', async (req, res, next) => {
    try {
      emptyQuery.parse(req.query);
      res.json(precinctSchema.parse(await options.service.precinct()));
    } catch (err) {
      next(err);
    }
  });
  router.post('/precinct/donate', options.requireAdminKey, (req, res, next) => {
    try {
      emptyQuery.parse(req.query);
      const parsed = donateBody.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ message: 'Choose an unclaimed found item.' });
        return;
      }
      if (!options.service.markDonated(parsed.data.id)) {
        res.status(404).json({ message: 'That item is not waiting for donation.' });
        return;
      }
      res.json({ donated: true });
    } catch (err) {
      next(err);
    }
  });
  return router;
}
