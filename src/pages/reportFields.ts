import { z } from 'zod';
import { config } from '../config';
import { isOnCampus } from '../domain/campus';
import { campusLocationSchema, foundReportInputSchema, imageInputSchema, lossWindowSchema, lostReportInputSchema } from '../domain/schemas';
import type { CampusLocation, FoundReportInput, LostReportInput } from '../domain/types';

const date = z.string().refine((value) => {
  const asUtc = Date.parse(`${value}Z`);
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
    && Number.isFinite(asUtc) && new Date(asUtc).toISOString().slice(0, 16) === value;
}, 'Choose a date and time.').transform((value) => Date.parse(`${value}${config.utcOffset}`));

const itemDetails = foundReportInputSchema.pick({ title: true, category: true, description: true });
const locationSchema = campusLocationSchema
  .refine(isOnCampus, 'Choose a location inside the campus area.');
const routeSchema = z.array(locationSchema).max(12);
type Field = 'title' | 'category' | 'description' | 'location' | 'start' | 'end' | 'route' | 'foundAt' | 'photo';
export type FieldErrors = Partial<Record<Field, string>>;

export type ReportDraft =
  | { kind: 'lost'; input: LostReportInput; photo?: File }
  | { kind: 'found'; input: FoundReportInput; photo?: File };

type Result<T> = { success: true; value: T } | { success: false; errors: FieldErrors };
type Details = z.infer<typeof itemDetails> & { photo?: File };
type Incident = { location?: CampusLocation; route: readonly CampusLocation[]; useRange: boolean };

function failure(error: z.ZodError): { success: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0]) as Field;
    errors[key] ??= key === 'category' ? 'Choose an item category.' : issue.message;
  }
  return { success: false, errors };
}

/** Validates the item and its optional photo independently of the location step. */
export function parseReportDetails(form: FormData): Result<Details> {
  const details = itemDetails.safeParse({ title: form.get('title'), category: form.get('category'), description: form.get('description') });
  const file = form.get('photo');
  const photo = file instanceof File && file.name ? file : undefined;
  if (!details.success) return failure(details.error);
  if (photo && !imageInputSchema.safeParse(photo).success) {
    return { success: false, errors: { photo: 'Choose a JPEG, PNG or WebP photo up to 8 MB.' } };
  }
  return { success: true, value: { ...details.data, photo } };
}

/** Combines validated item details with the selected pin and the campus-local incident time. */
export function parseReportForm(form: FormData, kind: 'lost' | 'found', now: number, incident: Incident): Result<ReportDraft> {
  const details = parseReportDetails(form);
  if (!details.success) return details;
  const { photo, ...item } = details.value;
  if (!incident.location) return { success: false, errors: { location: 'Choose where the item was lost or found.' } };
  const location = locationSchema.safeParse(incident.location);
  if (!location.success) return { success: false, errors: { location: 'Choose a location inside the campus area.' } };

  if (kind === 'found') {
    const clock = z.object({ foundAt: date }).safeParse({ foundAt: form.get('foundAt') });
    if (!clock.success) return failure(clock.error);
    if (clock.data.foundAt > now) return { success: false, errors: { foundAt: 'Choose a time that has already passed.' } };
    const input = foundReportInputSchema.parse({ ...item, location: location.data, foundAt: clock.data.foundAt });
    return { success: true, value: { kind, input, photo } };
  }
  const clock = z.object({ start: date, end: date }).safeParse({
    start: form.get('start'), end: form.get(incident.useRange ? 'end' : 'start'),
  });
  if (!clock.success) {
    const result = failure(clock.error);
    if (!incident.useRange) delete result.errors.end;
    return result;
  }
  const window = lossWindowSchema.safeParse(clock.data);
  if (!window.success) return failure(window.error);
  if (window.data.end > now) return {
    success: false, errors: { [incident.useRange ? 'end' : 'start']: 'Choose a time that has already passed.' },
  };
  const route = routeSchema.safeParse(incident.route);
  if (!route.success) return { success: false, errors: { route: 'Choose route stops inside the campus area.' } };
  const input = lostReportInputSchema.parse({ ...item, location: location.data, lossWindow: window.data, route: route.data });
  return { success: true, value: { kind, input, photo } };
}

/** Formats a date into a native datetime input using the campus offset. */
export function campusInputTime(now: number): string {
  const offset = Date.parse(`1970-01-01T00:00${config.utcOffset}`);
  return new Date(now - offset).toISOString().slice(0, 16);
}
