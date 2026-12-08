import { Type } from '@google/genai';
import { z } from 'zod';
import type { Gemini } from '../services/gemini';
import { objectSchema } from './agentSchemas';

const insightSchema = z.object({
  summary: z.string().trim().min(10).max(260),
}).strict();

export interface PrecinctMetrics {
  readonly topZone: string;
  readonly topZoneCount: number;
  readonly topCategory: string;
  readonly unclaimedDonationCount: number;
  readonly suspiciousCount: number;
}

/** Writes an actionable weekly campus trend insight from aggregated metrics without PII. */
export async function generatePrecinctInsight(metrics: PrecinctMetrics, gemini?: Gemini): Promise<string> {
  const fallback = metrics.topZoneCount > 0
    ? `${metrics.topZone} leads recent activity (${metrics.topZoneCount} reports, mainly ${metrics.topCategory}); place a staffed drop-box near its front desk.`
    : 'Campus loss density is evenly distributed this week; keep collection desks active at Central Library and North Gate.';
  if (!gemini) return fallback;
  try {
    const result = await gemini.generate({
      prompt: [
        'Write one concise, practical campus Lost & Found weekly operational insight (max 220 characters) based ONLY on these aggregate counts.',
        JSON.stringify(metrics),
      ].join('\n'),
      schema: insightSchema,
      responseSchema: objectSchema({ summary: { type: Type.STRING } }),
      tier: 'light',
    });
    return result.summary;
  } catch {
    return fallback;
  }
}

