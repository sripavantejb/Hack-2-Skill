// @vitest-environment node
import { PNG } from 'pngjs';
import request from 'supertest';
import { expect, it } from 'vitest';
import { campusLocations } from '../src/config';
import { caseSummarySchema } from '../src/domain/schemas';
import { createApp } from '../src/server/app';
import { createCaseService } from '../src/server/caseService';
import { snapshotSchema } from '../src/services/caseSnapshot';
import { createGemini } from '../src/services/gemini';

const now = Date.UTC(2026, 11, 8, 10);
const origin = 'https://sherlost.test';
const details = {
  title: 'Folding headphones', description: 'Matte black over ear headphones with a folding shell',
  category: 'Electronics', location: campusLocations.library,
};
const REASONING_MODEL = 'gemini-3.7-flash';
const LIGHT_MODEL = 'gemini-3.5-flash-lite';
const attributes = {
  category: 'Electronics', brand: '', colour: 'black', distinguishingFeatures: ['Folding shell'],
  visibleText: '', condition: 'Used',
};
const altText = { altText: 'Black folding headphones' };

function expectModel(model: string, prompt: string): void {
  const light = prompt.startsWith('Write a concise visual alt');
  expect(model).toBe(light ? LIGHT_MODEL : REASONING_MODEL);
}
const photo = PNG.sync.write({ width: 64, height: 64, data: Buffer.alloc(64 * 64 * 4, 255) }).toString('base64');

it('publishes only a derivative and grants match reasons and alerts to participants', async () => {
  let matchCalls = 0;
  const gemini = createGemini({
    model: REASONING_MODEL,
    lightModel: LIGHT_MODEL,
    transport: async (req) => {
      const contents = req.contents;
      if (!Array.isArray(contents)) throw new Error('Expected message parts.');
      const source = contents[0];
      if (!source || typeof source !== 'object' || !('parts' in source)) throw new Error('Missing message parts.');
      const prompt = source.parts?.[0]?.text ?? '';
      expectModel(req.model, prompt);
      if (prompt.startsWith('Write a concise visual alt')) return JSON.stringify(altText);
      if (prompt.startsWith('Locate all')) {
        return JSON.stringify({ clues: [{ kind: 'sticker', box: [200, 200, 500, 500], description: 'Purple ZXQ sticker' }] });
      }
      if (prompt.startsWith('Compare')) {
        matchCalls += 1;
        expect(source.parts?.some((part) => part.inlineData)).toBe(false);
        const input = JSON.parse(prompt.split('\n').at(-1) ?? '') as { candidates: { id: string }[] };
        return JSON.stringify({ scores: input.candidates.map(({ id }) => ({ id, similarity: 1 })) });
      }
      return JSON.stringify(attributes);
    },
  });
  const service = createCaseService(gemini, () => now);
  const app = createApp({
    service, origin, skipRateLimit: true,
    verifyToken: async (token) => ({ uid: token, admin: false }),
  });

  const offsite = await request(app).post('/api/cases').set('Authorization', 'Bearer owner').set('Origin', 'https://offsite.test').send({});
  expect(offsite.status).toBe(403);

  const lostBody = { kind: 'lost', input: { ...details, lossWindow: { start: now - 180_000, end: now - 120_000 } }, photo };
  const foundBody = { kind: 'found', input: { ...details, foundAt: now - 60_000 }, photo };
  const first = await request(app).post('/api/cases').set('Authorization', 'Bearer owner').set('Origin', origin).send(lostBody);
  expect(first.status).toBe(202);
  const lost = caseSummarySchema.parse(first.body);
  await service.idle();

  const second = await request(app).post('/api/cases').set('Authorization', 'Bearer finder').set('Origin', origin).send(foundBody);
  const found = caseSummarySchema.parse(second.body);
  expect(found.phase).toBe('processing');
  await service.idle();

  const getView = async (token: string) => snapshotSchema.parse((await request(app).get('/api/cases').set('Authorization', `Bearer ${token}`)).body);
  const [finderView, ownerView, publicView] = await Promise.all([getView('finder'), getView('owner'), getView('outsider')]);
  const evidence = publicView.cases.find(({ id }) => id === found.id)?.evidence;
  expect(evidence?.alt).toMatch(/Redacted evidence/);

  const image = await request(app).get(evidence?.url ?? '').responseType('blob');
  expect(image.headers['content-type']).toBe('image/png');
  const derivative = PNG.sync.read(image.body as Buffer);
  expect(derivative.data[(20 * 64 + 20) * 4]).toBe(59);
  expect(derivative.data[(63 * 64 + 63) * 4]).toBe(255);

  const starts = finderView.events.filter((entry) => entry.type === 'step_started').reverse();
  expect(starts.map(({ agent }) => agent)).toEqual(['intake', 'redactor', 'matcher', 'notifier']);
  expect(ownerView.matches[lost.id]?.some(({ relatedCase }) => relatedCase.id === found.id)).toBe(true);
  expect(finderView.alerts.some(({ caseId }) => caseId === found.id)).toBe(true);
  expect(ownerView.alerts.some(({ caseId }) => caseId === lost.id)).toBe(true);
  expect(publicView.events).toEqual([]);
  expect(publicView.alerts).toEqual([]);
  expect(matchCalls).toBeGreaterThan(0);
  expect(JSON.stringify([ownerView, publicView, finderView])).not.toMatch(/Purple ZXQ|distinguishingFeatures|reporterId|photo descriptor/);
});

it('keeps a found photo private when redaction output is malformed', async () => {
  const gemini = createGemini({
    model: REASONING_MODEL,
    lightModel: LIGHT_MODEL,
    transport: async (req) => {
      const contents = req.contents;
      const prompt = Array.isArray(contents) && typeof contents[0] === 'object' && contents[0] && 'parts' in contents[0]
        ? (contents[0].parts?.[0]?.text ?? '') : '';
      expectModel(req.model, prompt);
      if (prompt.startsWith('Write a concise visual alt')) return JSON.stringify(altText);
      return JSON.stringify(JSON.stringify(req.config?.responseSchema).includes('"clues"')
        ? { clues: [{ kind: 'sticker', box: [400, 300, 200, 500], description: 'Private detail' }] }
        : attributes);
    },
  });
  const service = createCaseService(gemini, () => now);
  const found = service.submit('pilot-viewer', { kind: 'found', input: { ...details, foundAt: now - 60_000 }, photo });
  await service.idle();
  expect((await service.publicEvidence(found.id)).bytes).toBeUndefined();
  expect(service.snapshot('public').cases.some(({ id }) => id === found.id)).toBe(false);
  const own = service.snapshot('pilot-viewer');
  expect(own.cases.find(({ id }) => id === found.id)?.phase).toBe('failed');
  expect(own.events.some(({ agent, type }) => agent === 'redactor' && type === 'step_failed')).toBe(true);
});
