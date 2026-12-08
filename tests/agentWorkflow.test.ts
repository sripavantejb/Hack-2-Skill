// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { PNG } from 'pngjs';
import { expect, it } from 'vitest';
import { createCaseApi } from '../src/server/caseApi';
import { createCaseService } from '../src/server/caseService';
import { createGemini } from '../src/services/gemini';
import { campusLocations } from '../src/config';
import { snapshotSchema } from '../src/services/caseSnapshot';
import { caseSummarySchema } from '../src/domain/schemas';

const now = Date.UTC(2026, 11, 8, 10);
const origin = 'https://sherlost.test';
const details = {
  title: 'Folding headphones', description: 'Matte black over ear headphones with a folding shell',
  category: 'Electronics', location: campusLocations.library,
};
const attributes = {
  category: 'Electronics', brand: '', colour: 'black', distinguishingFeatures: ['Folding shell'],
  visibleText: '', condition: 'Used', altText: 'Black folding headphones',
};
const data = Buffer.alloc(64 * 64 * 4, 255);
const bytes = PNG.sync.write({ width: 64, height: 64, data });
const photo = bytes.toString('base64');

it('publishes only a derivative and grants match reasons and alerts to participants', async () => {
  let matchCalls = 0;
  const gemini = createGemini({
    transport: async (request) => {
      const contents = request.contents;
      if (!Array.isArray(contents)) throw new Error('Expected message parts.');
      const source = contents[0];
      if (!source || typeof source !== 'object' || !('parts' in source)) throw new Error('Missing message parts.');
      const prompt = source.parts?.[0]?.text ?? '';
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
  const api = createCaseApi(service, randomBytes(32), origin);
  const open = async (): Promise<string> => {
    const response = await api(new Request(`${origin}/api/cases`));
    return response.headers.get('set-cookie')?.split(';')[0] ?? '';
  };
  const [owner, finder, outsider] = await Promise.all([open(), open(), open()]);
  const post = (cookie: string, body: object, site = origin): Promise<Response> => api(new Request(`${origin}/api/cases`, {
    method: 'POST', headers: { cookie, origin: site, 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
  const get = async (cookie: string) => {
    const response = await api(new Request(`${origin}/api/cases`, { headers: { cookie } }));
    return snapshotSchema.parse(await response.json());
  };
  expect((await post(owner, {}, 'https://offsite.test')).status).toBe(403);
  const lostBody = { kind: 'lost', input: { ...details, lossWindow: { start: now - 180_000, end: now - 120_000 } }, photo };
  const foundBody = { kind: 'found', input: { ...details, foundAt: now - 60_000 }, photo };
  const first = await post(owner, lostBody);
  expect(first.status).toBe(202);
  const lost = caseSummarySchema.parse(await first.json());
  await service.idle();
  const second = await post(finder, foundBody);
  const found = caseSummarySchema.parse(await second.json());
  expect(found.phase).toBe('processing');
  await service.idle();

  const finderView = await get(finder);
  const ownerView = await get(owner);
  const publicView = await get(outsider);
  const evidence = publicView.cases.find(({ id }) => id === found.id)?.evidence;
  expect(evidence?.alt).toMatch(/Redacted evidence/);
  const image = await api(new Request(`${origin}${evidence?.url}`));
  expect(image.headers.get('content-type')).toBe('image/png');
  const derivative = PNG.sync.read(Buffer.from(await image.arrayBuffer()));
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
    transport: async (request) => JSON.stringify(JSON.stringify(request.config?.responseSchema).includes("\"clues\"")
      ? { clues: [{ kind: 'sticker', box: [400, 300, 200, 500], description: 'Private detail' }] }
      : attributes),
  });
  const service = createCaseService(gemini, () => now);
  const found = service.submit('pilot-viewer', { kind: 'found', input: { ...details, foundAt: now - 60_000 }, photo });
  await service.idle();
  expect(service.publicEvidence(found.id)).toBeUndefined();
  expect(service.snapshot('public').cases.some(({ id }) => id === found.id)).toBe(false);
  const own = service.snapshot('pilot-viewer');
  expect(own.cases.find(({ id }) => id === found.id)?.phase).toBe('failed');
  expect(own.events.some(({ agent, type }) => agent === 'redactor' && type === 'step_failed')).toBe(true);
});
