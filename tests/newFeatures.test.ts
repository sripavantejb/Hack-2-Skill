// @vitest-environment node
import { PNG } from 'pngjs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { parseItinerary } from '../src/agents/itineraryAgent';
import { CAMPUS_LOCATIONS } from '../src/domain/campusData';
import { isSuspiciousClaimant } from '../src/domain/claimPolicy';
import { recoveryView } from '../src/domain/recovery';
import { DAY_MS } from '../src/domain/time';
import { createApp } from '../src/server/app';
import { createCaseService } from '../src/server/caseService';
import type { CaseStore, PersistedState } from '../src/server/caseStore';
import { precinctSchema } from '../src/services/caseSnapshot';
import { createGemini } from '../src/services/gemini';

const now = Date.UTC(2026, 11, 8, 10);
const REASONING_MODEL = 'gemini-3.7-flash';
const LIGHT_MODEL = 'gemini-3.5-flash-lite';
const origin = 'https://sherlost.test';
const png = PNG.sync.write({ width: 64, height: 64, data: Buffer.alloc(64 * 64 * 4, 255) }).toString('base64');

function mockGeminiForFullPipeline() {
  return createGemini({
    model: REASONING_MODEL,
    lightModel: LIGHT_MODEL,
    transport: async (req) => {
      const contents = req.contents;
      const prompt = (Array.isArray(contents) && typeof contents[0] === 'object' && contents[0] && 'parts' in contents[0]
        ? (contents[0].parts as { text?: string }[])[0]?.text : '') ?? '';
      const light = prompt.startsWith('Write a concise visual alt') || prompt.startsWith('Write one concise, practical');
      expect(req.model).toBe(light ? LIGHT_MODEL : REASONING_MODEL);
      if (prompt.startsWith('Write a concise visual alt')) return JSON.stringify({ altText: 'Black wireless headphones' });
      if (prompt.startsWith('Locate all')) {
        return JSON.stringify({
          clues: [
            { kind: 'sticker', box: [100, 100, 300, 300], description: 'Yellow cat sticker' },
            { kind: 'scratch', box: [400, 400, 700, 700], description: 'Diagonal dent near hinge' },
          ],
        });
      }
      if (prompt.startsWith('Compare')) {
        const input = JSON.parse(prompt.split('\n').at(-1) ?? '') as { candidates: { id: string }[] };
        return JSON.stringify({ scores: input.candidates.map(({ id }) => ({ id, similarity: 1 })) });
      }
      if (prompt.startsWith('Draft two neutral')) {
        return JSON.stringify({
          clueQuestions: ['What sticker appears on the lid?', 'Describe any dent or scratch near the hinge.'],
          decoyQuestion: 'What charm hangs from the zipper pull?',
        });
      }
      if (prompt.startsWith('Grade three ownership-verification')) {
        const items = JSON.parse(prompt.split('\n').at(-1) ?? '') as { type: string; claimantAnswer: string }[];
        return JSON.stringify({
          verdicts: items.map((item) => item.type === 'decoy'
            ? /no|none|isn't/i.test(item.claimantAnswer)
            : /cat|dent|hinge/i.test(item.claimantAnswer)),
        });
      }
      if (prompt.startsWith('Convert this student route')) {
        return JSON.stringify({
          stops: [
            { landmarkKey: 'library', approxTime: '10:00 AM' },
            { landmarkKey: 'cafeteria', approxTime: '1:00 PM' },
            { landmarkKey: 'gate', approxTime: '4:00 PM' },
          ],
        });
      }
      if (prompt.startsWith('Write one concise, practical campus')) {
        return JSON.stringify({ summary: 'Central Library leads electronics losses; add a drop-box at the front desk.' });
      }
      return JSON.stringify({
        category: 'Electronics', brand: 'Sony', colour: 'black',
        distinguishingFeatures: ['Foldable frame'], visibleText: '', condition: 'Good',
      });
    },
    embedTransport: async (model) => model === 'gemini-embedding-2-preview' ? [0.6, 0.8] : [0.5, 0.5],
  });
}

describe('connected agents, precinct admin claim, itinerary, and Firestore contract', () => {
  it('connects redactor clues into interrogator semantic grading with embeddings, shuffled decoy, and Good Samaritan badge', async () => {
    const gemini = mockGeminiForFullPipeline();
    const service = createCaseService(gemini, () => now);
    const app = createApp({
      service, origin, skipRateLimit: true, storeKind: 'firestore', storageKind: 'gcs', geminiEnabled: true,
      verifyToken: async (token) => ({ uid: token, admin: token === 'admin-token' }),
    });

    const health = await request(app).get('/api/health');
    expect(health.body).toEqual({ ok: true, store: 'firestore', storage: 'gcs', gemini: true, auth: 'firebase' });

    const base = {
      title: 'Black wireless headphones', category: 'Electronics',
      description: 'Matte black wireless headphones with padded earcups.', location: CAMPUS_LOCATIONS.library,
    };
    const lost = (await request(app).post('/api/cases').set('Authorization', 'Bearer owner').set('Origin', origin).send({
      kind: 'lost', input: { ...base, lossWindow: { start: now - 120_000, end: now - 60_000 } }, photo: png,
    })).body as { id: string };
    await service.idle();
    const found = (await request(app).post('/api/cases').set('Authorization', 'Bearer finder').set('Origin', origin).send({
      kind: 'found', input: { ...base, foundAt: now - 30_000 }, photo: png,
    })).body as { id: string };
    await service.idle();

    const pair = { lostId: lost.id, foundId: found.id };
    const statusRes = await request(app).post('/api/recovery').set('Authorization', 'Bearer owner').set('Origin', origin).send({ ...pair, action: 'status' });
    const status = recoveryView.parse(statusRes.body);
    expect(status.status).toBe('questions');
    expect(status.questions).toHaveLength(3);
    expect(JSON.stringify(status)).not.toMatch(/Yellow cat sticker|Diagonal dent/);

    const answers = status.questions!.map((q) => {
      if (q.includes('sticker')) return 'a sticker of a cat';
      if (q.includes('hinge') || q.includes('dent')) return 'dent by the hinge';
      return 'there is no charm';
    }) as [string, string, string];

    const verified = recoveryView.parse((await request(app).post('/api/recovery').set('Authorization', 'Bearer owner').set('Origin', origin)
      .send({ ...pair, action: 'verify', answers })).body);
    expect(verified.status).toBe('verified');
    expect(verified.meeting?.name).toBe('Central Library Front Desk');

    const issued = recoveryView.parse((await request(app).post('/api/recovery').set('Authorization', 'Bearer owner').set('Origin', origin)
      .send({ ...pair, action: 'issue' })).body);
    const completed = recoveryView.parse((await request(app).post('/api/recovery').set('Authorization', 'Bearer finder').set('Origin', origin)
      .send({ ...pair, action: 'confirm', code: issued.code })).body);
    expect(completed.status).toBe('complete');
    expect(completed.badge).toBe('Good Samaritan');
  });

  it('parses natural-language itineraries and enforces admin custom claim, 30-day donations, and suspicious claims', async () => {
    const gemini = mockGeminiForFullPipeline();
    const stops = await parseItinerary('library at 10, cafeteria around 1, 4pm bus', gemini);
    expect(stops.map((s) => s.place)).toEqual(['Central Library', 'Student Cafeteria', 'North Gate']);
    const fallbackStops = await parseItinerary('library at 10 then north gate at 4pm');
    expect(fallbackStops.map((s) => s.place)).toEqual(['Central Library', 'North Gate']);

    expect(isSuspiciousClaimant(['f1', 'f2', 'f3'], 'f4')).toBe(true);
    expect(isSuspiciousClaimant(['f1', 'f2'], 'f3')).toBe(false);

    const savedState: PersistedState = {
      reports: [], summaries: [], matches: [], events: [], notifications: [], clues: [],
      privateEvidence: [], attempts: [], approvals: [], auditLogs: [], images: [],
    };
    const spyStore: CaseStore = {
      kind: 'firestore',
      load: async () => savedState,
      saveReport: async (report, summary) => { savedState.reports.push(report); savedState.summaries.push(summary); },
      saveSummary: async () => undefined,
      saveClues: async () => undefined,
      savePrivateEvidence: async () => undefined,
      saveMatch: async () => undefined,
      saveEvent: async () => undefined,
      saveNotification: async () => undefined,
      saveAttempt: async () => undefined,
      saveApproval: async () => undefined,
      saveAudit: async (entry) => { savedState.auditLogs.push(entry); },
      close: async () => undefined,
    };
    const oldTime = now - 32 * DAY_MS;
    const service = createCaseService(gemini, () => oldTime, { store: spyStore });
    await service.idle();
    expect(savedState.reports.length).toBe(10);

    const freshService = createCaseService(gemini, () => now, { store: spyStore, initial: savedState });
    const app = createApp({
      service: freshService, origin, skipRateLimit: true,
      verifyToken: async (token) => ({ uid: token, admin: token === 'admin-token' }),
    });
    expect((await request(app).get('/api/precinct')).status).toBe(401);
    expect((await request(app).get('/api/precinct').set('Authorization', 'Bearer normal-user')).status).toBe(403);
    const adminResp = await request(app).get('/api/precinct').set('Authorization', 'Bearer admin-token');
    expect(adminResp.status).toBe(200);
    const adminData = precinctSchema.parse(adminResp.body);
    expect(adminData.donationQueue.length).toBe(6);
    expect(adminData.insight).toContain('Central Library');
  });
});
