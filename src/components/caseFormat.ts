import { config } from '../config';

const date = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: config.timeZone,
});

/** Formats a case number as it appears on evidence and report receipts. */
export function caseLabel(number: number): string {
  return `Case #${String(number).padStart(4, '0')}`;
}

/** Formats a timestamp in campus time. */
export function campusDate(timestamp: number): string {
  return date.format(timestamp);
}
