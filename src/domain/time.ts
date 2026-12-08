import type { LossWindow } from './types';

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** Returns elapsed time after the entire loss window, or null for impossible chronology. */
export function elapsedAfterLoss(window: LossWindow, foundAt: number): number | null {
  return foundAt > window.end ? foundAt - window.end : null;
}

/** Formats an elapsed interval for a match reason. */
export function elapsedLabel(milliseconds: number): string {
  if (milliseconds < MINUTE_MS) return 'less than a minute';
  if (milliseconds < HOUR_MS) return `${Math.floor(milliseconds / MINUTE_MS)} min`;
  if (milliseconds < DAY_MS) return `${Math.floor(milliseconds / HOUR_MS)} hr`;
  const days = Math.floor(milliseconds / DAY_MS);
  return `${days} day${days === 1 ? '' : 's'}`;
}
