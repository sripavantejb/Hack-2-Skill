// @vitest-environment node
import request from 'supertest';
import { expect, it } from 'vitest';
import { campusLocations } from '../src/config';
import { createApp } from '../src/server/app';
import { createCaseService } from '../src/server/caseService';
import { sessionClients } from './session';

const origin = 'https://sherlost.test';
const lostInput = {
  title: 'Private navy notebook', category: 'Books & stationery' as const,
  description: 'A navy hardcover notebook with blank pages.',
  location: campusLocations.library,
  lossWindow: { start: Date.UTC(2026, 11, 8, 8), end: Date.UTC(2026, 11, 8, 9) },
};

function appFor() {
  const service = createCaseService(undefined, () => Date.UTC(2026, 11, 8, 12));
  return createApp({
    service, origin, skipRateLimit: true, adminKey: 'campus-admin-key', parseItinerary: async () => [],
    cookieSecret: Buffer.from('session-secret-for-tests'),
  });
}

it('issues a session cookie and replaces a tampered one', async () => {
  const app = appFor();
  const first = await request(app).get('/api/cases');
  expect(first.status).toBe(200);
  const issued = String(first.headers['set-cookie']);
  expect(issued).toMatch(/sherlost-session=[a-f0-9]{64}\.[a-f0-9]{64}/);
  const again = await request(app).get('/api/cases').set('Cookie', issued.split(';')[0] ?? '');
  expect(again.headers['set-cookie']).toBeUndefined();
  const tampered = await request(app).get('/api/cases').set('Cookie', 'sherlost-session=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
  expect(String(tampered.headers['set-cookie'])).toMatch(/sherlost-session=/);
  expect(tampered.status).toBe(200);
});

it('hides another session lost report, claim, alerts and handover code', async () => {
  const app = appFor();
  const { post, get } = sessionClients(app, origin);
  const filed = await post('owner', 'cases', { kind: 'lost', input: lostInput, reporterId: 'impostor', uid: 'impostor' });
  expect(filed.status).toBe(202);
  const id = (filed.body as { id: string }).id;
  const ownerView = await get('owner');
  const otherView = await get('other');
  expect(JSON.stringify(ownerView.body)).toContain(id);
  expect(JSON.stringify(otherView.body)).not.toContain(id);
  expect(JSON.stringify(otherView.body)).not.toMatch(/Private navy notebook/);
  const claim = await post('other', 'recovery', { action: 'status', lostId: id, foundId: 'missing-found' });
  expect(claim.status).toBe(404);
  expect(JSON.stringify(claim.body)).not.toMatch(/code|zxq|sticker/i);
  const issued = await post('finder', 'recovery', { action: 'issue', lostId: id, foundId: 'missing-found' });
  expect(issued.status).toBe(404);
  expect(JSON.stringify(issued.body)).not.toMatch(/[a-f0-9]{64}/);
});

it('rejects cross-origin writes and gates donation on the admin key', async () => {
  const app = appFor();
  const cross = await request(app).post('/api/itinerary').set('Origin', 'https://evil.test').send({ notes: 'library at 10' });
  expect(cross.status).toBe(403);
  const precinct = await request(app).get('/api/precinct');
  expect(precinct.status).toBe(200);
  const body = JSON.stringify(precinct.body);
  expect(body).not.toMatch(/sherlost-session|actorId|zxq-comet|plinth-mark/);
  expect((await request(app).post('/api/precinct/donate').set('Origin', origin).send({ id: 'missing' })).status).toBe(403);
  expect((await request(app).post('/api/precinct/donate').set('Origin', origin).set('x-admin-key', 'campus-admin-key').send({ id: 'missing' })).status).toBe(404);
  const keyed = await request(app).post('/api/precinct/donate').set('Origin', origin).set('x-admin-key', 'campus-admin-key')
    .send({ id: 'x'.repeat(8) });
  expect(keyed.status).toBe(404);
});
