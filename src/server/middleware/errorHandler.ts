import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { ReportSubmissionError, ResourceNotFoundError } from '../../services/reportSubmissionError';
import { log } from '../logger';

/** Central error handler returning safe JSON error payloads without leaking stack traces. */
export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ message: 'The request body could not be parsed as JSON.' });
    return;
  }
  if (typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.too.large') {
    res.status(413).json({ message: 'The uploaded payload exceeds the allowed size limit.' });
    return;
  }
  if (err instanceof ResourceNotFoundError) {
    res.status(404).json({ message: 'Not found.' });
    return;
  }
  if (err instanceof ReportSubmissionError) {
    res.status(422).json({ message: err.message });
    return;
  }
  if (err instanceof ZodError) {
    res.status(422).json({ message: 'Check the submitted fields and try again.' });
    return;
  }
  log('ERROR', 'Unhandled API error', {
    method: req.method,
    path: req.path,
    error: err instanceof Error ? err.message : 'Unknown error',
  });
  res.status(500).json({ message: 'The service is temporarily unavailable.' });
}

