// @vitest-environment node
import request from 'supertest';
import { expect, it } from 'vitest';
import { campusLocations } from '../src/config';
import { recoveryView } from '../src/domain/recovery';
import { createApp } from '../src/server/app';
import { createCaseService } from '../src/server/caseService';

const origin = 'https://sherlost.test';
const correct = ['Blue star sticker', 'Small white scratch', 'None'];
const base = {
  title: 'Black umbrella with wood handle', category: 'Other',
  description: 'A folded black umbrella with a wooden handle and a metal tip.',
  location: campusLocations.library,
};

async function setup() {
  let time = Date.UTC(2026, 11, 8, 10);
  const service = createCaseService(undefined, () => time);
  const app = createApp({
    service, origin, skipRateLimit: true,
    verifyToken: async (token) => ({ uid: token, admin: false }),
  });
  const post = (token: string, path: string, body: unknown, site = origin) =>
    request(app).post(`/api/${path}`).set('Authorization', `Bearer ${token}`).set('Origin', site).send(body);
  const snapshot = (token: string) =>
    request(app).get('/api/cases').set('Authorization', `Bearer ${token}`);

  const lost = (await post('owner', 'cases', {
    kind: 'lost', input: { ...base, lossWindow: { start: time - 180_000, end: time - 120_000 } },
  })).body as { id: string };
  const found = (await post('finder', 'cases', {
    kind: 'found', input: { ...base, foundAt: time - 60_000 },
    privateEvidence: { mark: correct[0], detail: correct[1], noInventoryLabel: true },
  })).body as { id: string };
  await service.idle();
  const pair = { lostId: lost.id, foundId: found.id };
  return {
    post, snapshot, pair, service, time: () => time, advance: (ms: number) => { time += ms; },
  };
}

it('takes two participants from a match to a completed pickup while keeping evidence private', async () => {
  const { post, snapshot, pair, service, time } = await setup();
  expect((await post('outsider', 'recovery', { ...pair, action: 'status' })).status).toBe(422);
  expect((await post('owner', 'recovery', { ...pair, action: 'status' }, 'https://outside.test')).status).toBe(403);
  const challenge = recoveryView.parse((await post('owner', 'recovery', { ...pair, action: 'status' })).body);
  expect(challenge.questions).toHaveLength(3);
  expect(JSON.stringify(challenge)).not.toContain(correct[0]);
  expect((await snapshot('outsider')).text).not.toMatch(/Blue star sticker|Small white scratch|noInventoryLabel/);

  expect(recoveryView.parse((await post('owner', 'recovery', {
    ...pair, action: 'verify', answers: ['blue star sticker', 'small white scratch', 'no label'],
  })).body).status).toBe('verified');
  const forbidden = recoveryView.parse((await post('finder', 'recovery', { ...pair, action: 'issue' })).body);
  expect(forbidden.code).toBeUndefined();
  const issued = recoveryView.parse((await post('owner', 'recovery', { ...pair, action: 'issue' })).body);
  const previous = issued.code;
  const refreshed = recoveryView.parse((await post('owner', 'recovery', { ...pair, action: 'issue' })).body);
  const code = refreshed.code;
  expect(code).toMatch(/^[a-f0-9]{64}$/);
  expect((await post('finder', 'recovery', { ...pair, action: 'confirm', code: previous })).status).toBe(422);
  expect(recoveryView.parse((await post('owner', 'recovery', { ...pair, action: 'confirm', code })).body).status).toBe('unavailable');

  const returns = await Promise.all([
    post('finder', 'recovery', { ...pair, action: 'confirm', code }),
    post('finder', 'recovery', { ...pair, action: 'confirm', code }),
  ]);
  for (const result of returns) expect(recoveryView.parse(result.body).status).toBe('complete');
  const publicAfter = (await snapshot('outsider')).text;
  expect(publicAfter).toContain('"recovered":true');
  expect(publicAfter).not.toContain(code ?? 'never-issued');

  const later = (await post('outsider', 'cases', {
    kind: 'lost', input: { ...base, lossWindow: { start: time() - 180_000, end: time() - 120_000 } },
  })).body as { id: string };
  await service.idle();
  const laterView = (await snapshot('outsider')).body as { matches: Record<string, unknown> };
  expect(laterView.matches[later.id]).toBeUndefined();
  const ownerAfter = (await snapshot('owner')).text;
  expect(ownerAfter.match(/Pickup confirmed\. The item was returned\./g)).toHaveLength(1);
});

it('counts a guessed decoy as a failure, locks attempts and rejects expired codes', async () => {
  const { post, pair, advance } = await setup();
  for (let n = 0; n < 2; n += 1) {
    const current = recoveryView.parse((await post('owner', 'recovery', { ...pair, action: 'verify', answers: [correct[0], correct[1], 'A12'] })).body);
    if (n === 0) expect(current.attemptsRemaining).toBe(1);
    else expect(current.status).toBe('locked');
  }
  const locked = await post('owner', 'recovery', { ...pair, action: 'verify', answers: correct });
  expect(recoveryView.parse(locked.body).status).toBe('locked');
  advance(31 * 60_000);
  await post('owner', 'recovery', { ...pair, action: 'verify', answers: correct });
  const issued = recoveryView.parse((await post('owner', 'recovery', { ...pair, action: 'issue' })).body);
  advance(48 * 60 * 60_000 + 60_000);
  expect((await post('finder', 'recovery', { ...pair, action: 'confirm', code: issued.code })).status).toBe(422);
});
