// @vitest-environment node
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { run } from '../src/agents/webSearchAgent';
import { campusCenter } from '../src/config';
import { createApp } from '../src/server/app';
import { createCaseService } from '../src/server/caseService';
import { createGemini } from '../src/services/gemini';

it('enables Google grounding and sends only validated HTTPS sources to the browser', async () => {
  const transport = vi.fn().mockResolvedValue({
    text: '{"answer":"Check with the student services office."}',
    grounding: { groundingChunks: [
      { web: { title: 'Student Services', uri: 'https://campus.example.edu/student-services' } },
      { web: { title: 'Unsafe link', uri: 'javascript:alert(1)' } },
    ] },
  });
  const result = await run(createGemini({ transport }), 'Campus lost and found office');
  expect(result.sources).toEqual([{ title: 'Student Services', url: 'https://campus.example.edu/student-services' }]);
  expect(transport.mock.calls[0]?.[0].config.tools).toEqual([{ googleSearch: {} }]);
});

it('allows keyless reports with in-boundary device coordinates and enforces auth and origin on search', async () => {
  const origin = 'https://sherlost.test';
  const now = Date.UTC(2026, 11, 8, 10);
  const search = vi.fn().mockResolvedValue({ answer: 'Found an official page.', sources: [{ title: 'Student desk', url: 'https://campus.example.edu' }] });
  const service = createCaseService(undefined, () => now);
  const app = createApp({
    service, origin, skipRateLimit: true, search,
    verifyToken: async (token) => ({ uid: token, admin: false }),
  });

  expect((await request(app).post('/api/web-search').send({ query: 'Campus office' })).status).toBe(401);
  expect((await request(app).post('/api/web-search').set('Authorization', 'Bearer u1').set('Origin', 'https://outside.test').send({ query: 'Campus office' })).status).toBe(403);
  expect((await request(app).post('/api/web-search').set('Authorization', 'Bearer u1').set('Origin', origin).send({ query: 'a' })).status).toBe(422);
  expect((await request(app).post('/api/web-search').set('Authorization', 'Bearer u1').set('Origin', origin).send({ query: 'Campus office' })).status).toBe(200);
  expect(search).toHaveBeenCalledOnce();

  const input = {
    title: 'Test charger', description: 'White USB-C charger with a grey cord.',
    category: 'Electronics', foundAt: now - 60_000,
    location: { ...campusCenter, lat: campusCenter.lat + 0.0002, name: 'Current device location' },
  };
  const report = await request(app).post('/api/cases').set('Authorization', 'Bearer u1').set('Origin', origin).send({ kind: 'found', input });
  expect(report.status).toBe(202);
  await service.idle();
  const publicCase = service.snapshot('other').cases.find(({ title }) => title === 'Test charger');
  expect(publicCase?.phase).toBe('complete');
  expect(publicCase?.location).toBe('Central Library');
  expect(JSON.stringify(publicCase)).not.toContain('Current device location');
  const offCampus = await request(app).post('/api/cases').set('Authorization', 'Bearer u1').set('Origin', origin)
    .send({ kind: 'found', input: { ...input, location: { name: 'Outside', lat: 0, lng: 0 } } });
  expect(offCampus.status).toBe(422);
});
