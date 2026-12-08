import { z } from 'zod';

const id = z.string().regex(/^[a-zA-Z0-9-]{1,100}$/);
const answer = z.string().trim().min(1).max(160).regex(/[\p{L}\p{N}]/u);
export const recoveryCode = z.string().regex(/^[a-f0-9]{64}$/);
export const privateEvidenceSchema = z.object({ mark: answer, detail: answer, noInventoryLabel: z.literal(true) }).strict();
export type PrivateEvidence = z.infer<typeof privateEvidenceSchema>;

const pair = { lostId: id, foundId: id };
export const recoveryAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('status'), ...pair }).strict(),
  z.object({ action: z.literal('verify'), ...pair, answers: z.tuple([answer, answer, answer]) }).strict(),
  z.object({ action: z.literal('issue'), ...pair }).strict(),
  z.object({ action: z.literal('confirm'), ...pair, code: recoveryCode }).strict(),
]);
export type RecoveryAction = z.infer<typeof recoveryAction>;

export const recoveryView = z.object({
  role: z.enum(['claimant', 'finder', 'demo']),
  status: z.enum(['unavailable', 'questions', 'locked', 'waiting', 'verified', 'complete']),
  attemptsRemaining: z.number().int().nonnegative().optional(),
  retryAt: z.number().int().nonnegative().optional(),
  questions: z.tuple([z.string(), z.string(), z.string()]).optional(),
  meeting: z.object({ name: z.string(), lat: z.number(), lng: z.number() }).optional(),
  code: recoveryCode.optional(),
  expiresAt: z.number().int().nonnegative().optional(),
  badge: z.literal('Good Samaritan').optional(),
}).strict();
export type RecoveryView = z.infer<typeof recoveryView>;

export const claimQuestions = [
  'Describe a distinctive mark, label or design on the item.',
  'Describe another distinctive detail, such as a feature on the other side or inside.',
  'What text is on the campus inventory label, if there is one?',
] as const;
