import type { z } from 'zod';
import type {
  auditEntrySchema, boundingBoxSchema, campusLocationSchema, caseEventSchema, caseSummarySchema, categorySchema,
  claimSchema, foundReportInputSchema, foundReportSchema, handoverSchema, handoverTokenSchema,
  itemAttributesSchema, itineraryStopSchema, lossWindowSchema, lostReportInputSchema, lostReportSchema, matchSchema,
  notificationSchema, pointSchema, routeStopSchema, secretClueSchema,
} from './schemas';

export type Category = z.infer<typeof categorySchema>;
export type Point = z.infer<typeof pointSchema>;
export type CampusLocation = z.infer<typeof campusLocationSchema>;
export type RouteStop = z.infer<typeof routeStopSchema>;
export type LossWindow = z.infer<typeof lossWindowSchema>;
export type ItemAttributes = z.infer<typeof itemAttributesSchema>;
export type LostReportInput = z.input<typeof lostReportInputSchema>;
export type FoundReportInput = z.input<typeof foundReportInputSchema>;
export type LostReport = z.infer<typeof lostReportSchema>;
export type FoundReport = z.infer<typeof foundReportSchema>;
export type Report = LostReport | FoundReport;
export type CaseSummary = z.infer<typeof caseSummarySchema>;
export type Match = z.infer<typeof matchSchema>;
export type Claim = z.infer<typeof claimSchema>;
export type Handover = z.infer<typeof handoverSchema>;
export type HandoverToken = z.infer<typeof handoverTokenSchema>;
export type CaseEvent = z.infer<typeof caseEventSchema>;
export type SecretClue = z.infer<typeof secretClueSchema>;
export type BoundingBox = z.infer<typeof boundingBoxSchema>;
export type Notification = z.infer<typeof notificationSchema>;
export type AuditEntry = z.infer<typeof auditEntrySchema>;
export type ItineraryStop = z.infer<typeof itineraryStopSchema>;
