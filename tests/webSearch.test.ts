// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { run } from '../src/agents/webSearchAgent';
import { createGemini } from '../src/services/gemini';
import { createCaseApi } from '../src/server/caseApi';
import { createCaseService } from '../src/server/caseService';
import { campusCenter } from '../src/config';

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

it('allows keyless reports with in-boundary device coordinates and restricts search to same-origin sessions', async () => {
  const origin = 'https://sherlost.test';
  const now = Date.UTC(2026, 11, 8, 10);
  const search = vi.fn().mockResolvedValue({ answer: 'Found an official page.', sources: [{ title: 'Student desk', url: 'https://campus.example.edu' }] });
  const service = createCaseService(undefined, () => now);
  const api = createCaseApi(service, randomBytes(32), origin, search);
  const view = await api(new Request(`${origin}/api/cases`));
  const cookie = view.headers.get('set-cookie')?.split(';')[0] ?? '';
  const post = (path: string, body: object, site = origin): Promise<Response> => api(new Request(`${origin}${path}`, {
    method: 'POST', headers: { cookie, origin: site, 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
  expect((await post('/api/web-search', { query: 'Campus office' }, 'https://outside.test')).status).toBe(403);
  expect((await post('/api/web-search', { query: 'a' })).status).toBe(422);
  expect((await post('/api/web-search', { query: 'Campus office' })).status).toBe(200);
  expect(search).toHaveBeenCalledOnce();

  const input = {
    title: 'Test charger', description: 'White USB-C charger with a grey cord.',
    category: 'Electronics', foundAt: now - 60_000,
    location: { ...campusCenter, lat: campusCenter.lat + 0.0002, name: 'Current device location' },
  };
  const report = await post('/api/cases', { kind: 'found', input });
  expect(report.status).toBe(202);
  await service.idle();
  const publicCase = service.snapshot('other').cases.find(({ title }) => title === 'Test charger');
  expect(publicCase?.phase).toBe('complete');
  expect(publicCase?.location).toBe('Central Library');
  expect(JSON.stringify(publicCase)).not.toContain('Current device location');
  const offCampus = await post('/api/cases', { kind: 'found', input: { ...input, location: { name: 'Outside', lat: 0, lng: 0 } } });
  expect(offCampus.status).toBe(422);
});
