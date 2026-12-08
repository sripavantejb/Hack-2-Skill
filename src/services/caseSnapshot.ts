import { z } from 'zod';
import { publicCampusZone } from '../domain/campus';
import {
  caseEventSchema, caseSummarySchema, matchSchema, notificationTypes,
} from '../domain/schemas';
import type { CaseSummary, Report } from '../domain/types';

const match = z.object({
  relatedCase: caseSummarySchema, score: z.number().min(0).max(1),
  reasons: z.array(z.string().max(240)).max(8), factors: matchSchema.shape.components.optional(),
}).strict();
const alert = z.object({
  id: z.string(), caseId: z.string(),
  type: z.enum(notificationTypes).optional(),
  message: z.string().max(180).optional(),
  createdAt: z.number(),
}).strict();

export const snapshotSchema = z.object({
  cases: z.array(caseSummarySchema), matches: z.record(z.array(match)), events: z.array(caseEventSchema),
  webSearchEnabled: z.boolean().optional(), alerts: z.array(alert), matchCount: z.number().int().nonnegative(),
}).strict();

export const precinctSchema = z.object({
  insight: z.string().max(260),
  hotspots: z.array(z.object({ name: z.string(), count: z.number().int().nonnegative(), lat: z.number(), lng: z.number() }).strict()),
  donationQueue: z.array(z.object({
    id: z.string(), caseNumber: z.number().int().positive(), title: z.string(),
    category: z.string(), location: z.string(), ageDays: z.number().int().nonnegative(),
  }).strict()),
  suspiciousClaims: z.array(z.object({
    id: z.string(), actorTag: z.string(), lostId: z.string(), foundId: z.string(),
    action: z.enum(['verify', 'issue', 'confirm']), outcome: z.enum(['passed', 'failed', 'locked']), at: z.number(),
  }).strict()),
}).strict();

/** Projects a report to its limited browser representation. */
export function summarize(report: Report, phase?: CaseSummary['phase'], publishedPhoto = false): CaseSummary {
  const aiAlt = report.attributes.altText ? `Redacted evidence: ${report.attributes.altText}`.slice(0, 180) : undefined;
  return caseSummarySchema.parse({
    id: report.id, caseNumber: report.caseNumber, kind: report.kind, title: report.title,
    category: report.category, location: publicCampusZone(report.location).name, createdAt: report.createdAt,
    occurredAt: report.kind === 'lost' ? report.lossWindow.end : report.foundAt,
    phase, evidence: publishedPhoto && report.kind === 'found' ? {
      url: `/api/evidence/${report.id}`,
      alt: aiAlt ?? `Redacted evidence photo for a found item in the ${report.category} category`,
    } : undefined,
  });
}
