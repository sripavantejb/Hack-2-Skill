import { z } from 'zod';

export const reportKinds = ['lost', 'found'] as const;
export const categories = ['Electronics', 'Accessories', 'Bags', 'Keys', 'Books & stationery', 'Other'] as const;
export const imageMimeTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const maxImageBytes = 5 * 1024 * 1024;

const text = (max: number, min = 1): z.ZodString => z.string().trim().min(min).max(max);
const id = text(128);
const instant = z.number().int().nonnegative().max(8.64e15);
const fraction = z.number().min(0).max(1);

export const categorySchema = z.enum(categories);
export const pointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
}).strict();
export const campusLocationSchema = pointSchema.extend({ name: text(90) });
export const routeStopSchema = campusLocationSchema.extend({ at: instant.optional() });
export const lossWindowSchema = z.object({ start: instant, end: instant }).strict().refine(
  ({ start, end }) => start <= end,
  { path: ['end'], message: 'The latest possible time must follow the earliest time.' },
);
export const imageDescriptorSchema = z.array(fraction).length(64).refine(
  (bins) => Math.abs(bins.reduce((sum, bin) => sum + bin, 0) - 1) < 0.001,
  'The image histogram must be normalized.',
);
export const imageInputSchema = z.object({
  type: z.enum(imageMimeTypes),
  size: z.number().int().positive().max(maxImageBytes),
});
export const itemAttributesSchema = z.object({
  category: categorySchema,
  brand: text(60).optional(),
  colour: text(60).optional(),
  visibleText: z.array(text(120)).max(20).default([]),
  condition: text(120).optional(),
  descriptionTerms: z.array(text(50)).max(160),
  imageDescriptor: imageDescriptorSchema.optional(),
  embedding: z.array(z.number().finite()).min(1).max(3072).optional(),
  distinguishingFeatures: z.array(text(100)).max(12).optional(),
  altText: text(180).optional(),
}).strict();

const inputDetails = z.object({
  title: z.string().trim().min(3, 'Enter an item name with at least 3 characters.').max(70),
  category: categorySchema,
  description: z.string().trim().min(12, 'Enter at least 12 characters of description.').max(1200),
  location: campusLocationSchema,
}).strict();
export const lostReportInputSchema = inputDetails.extend({
  lossWindow: lossWindowSchema,
  route: z.array(routeStopSchema).max(12).default([]),
});
export const foundReportInputSchema = inputDetails.extend({ foundAt: instant });
const record = z.object({
  id,
  reporterId: id,
  caseNumber: z.number().int().positive(),
  createdAt: instant,
  attributes: itemAttributesSchema,
}).strict();
export const lostReportSchema = lostReportInputSchema.merge(record).extend({ kind: z.literal('lost') });
export const foundReportSchema = foundReportInputSchema.merge(record).extend({
  kind: z.literal('found'),
  redactedImageUrl: z.string().regex(/^\/api\/evidence\/[a-z0-9-]{1,80}$/).optional(),
});
export const caseSummarySchema = z.object({
  id,
  caseNumber: z.number().int().positive(),
  kind: z.enum(reportKinds),
  title: text(70),
  category: categorySchema,
  location: text(90),
  occurredAt: instant,
  createdAt: instant,
  phase: z.enum(['processing', 'complete', 'failed']).optional(),
  recovered: z.boolean().optional(),
  evidence: z.object({
    url: z.string().regex(/^\/api\/evidence\/[a-z0-9-]{1,80}$/),
    alt: text(180),
  }).strict().optional(),
}).strict();
export const matchSchema = z.object({
  lostId: id, foundId: id, score: fraction, reasons: z.array(text(240)).max(8),
  components: z.object({
    visual: fraction, description: fraction, location: fraction, time: fraction,
  }).strict(),
}).strict();

export const boundingBoxSchema = z.object({
  x: fraction, y: fraction, width: fraction, height: fraction,
}).strict().refine(
  ({ x, y, width, height }) => width > 0 && height > 0 && x + width <= 1 + Number.EPSILON && y + height <= 1 + Number.EPSILON,
  'A clue must be a positive rectangle within the image.',
);
export const clueKinds = ['sticker', 'scratch', 'name', 'keychain', 'wallpaper', 'serial', 'other'] as const;
export const clueKindSchema = z.enum(clueKinds);
export const secretClueSchema = z.object({
  id, foundId: id,
  kind: clueKindSchema,
  answer: text(300),
  box: boundingBoxSchema,
}).strict();

export const claimSchema = z.object({
  id, lostId: id, foundId: id, claimantId: id,
  status: z.enum(['pending', 'verified', 'rejected']),
  createdAt: instant,
  failedAttempts: z.number().int().nonnegative(),
  lockedUntil: instant.optional(),
}).strict();
export const claimAnswerInputSchema = z.object({
  claimId: id,
  answers: z.tuple([text(600), text(600), text(600)]),
}).strict();
export const tokenDigestSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const handoverTokenSchema = z.object({
  digest: tokenDigestSchema, expiresAt: instant, redeemedAt: instant.optional(),
}).strict();
export const handoverSchema = z.object({
  id, claimId: id, meetingSpot: campusLocationSchema,
  scheduledAt: instant, token: handoverTokenSchema,
}).strict();
export const caseEventSchema = z.object({
  id, caseId: id, at: instant,
  agent: z.enum(['intake', 'redactor', 'matcher', 'interrogator', 'notifier', 'handover', 'coordinator']),
  type: z.enum(['report_received', 'match_scan', 'notification_created', 'claim_reviewed', 'handover_updated', 'step_started', 'step_completed', 'step_failed', 'evidence_redacted']),
  message: text(200),
}).strict();
export const notificationTypes = ['possible_match', 'claim_verified', 'handover_ready'] as const;
export const notificationSchema = z.object({
  id, recipientId: id, caseId: id, matchId: id,
  type: z.enum(notificationTypes),
  message: text(180).optional(),
  createdAt: instant,
}).strict();

export const auditEntrySchema = z.object({
  id,
  actorId: id,
  lostId: id,
  foundId: id,
  action: z.enum(['verify', 'issue', 'confirm']),
  outcome: z.enum(['passed', 'failed', 'locked']),
  suspicious: z.boolean(),
  at: instant,
}).strict();

export const itineraryInputSchema = z.object({
  notes: text(500, 3),
}).strict();

export const itineraryStopSchema = z.object({
  place: text(90),
  approxTime: text(40),
  location: campusLocationSchema,
}).strict();
