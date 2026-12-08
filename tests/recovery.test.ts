// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import { campusLocations } from '../src/config';
import { recoveryView } from '../src/domain/recovery';
import { createCaseApi } from '../src/server/caseApi';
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
  const request = createCaseApi(service, randomBytes(32), origin);
  async function session() {
    const opened = await request(new Request(`${origin}/api/cases`));
    const cookie = opened.headers.get('set-cookie')?.split(';')[0] ?? '';
    async function post(path: string, body: unknown, from = origin): Promise<Response> {
      return request(new Request(`${origin}/api/${path}`, {
        method: 'POST', headers: { cookie, origin: from, 'content-type': 'application/json' }, body: JSON.stringify(body),
      }));
    }
    return { post, snapshot: () => request(new Request(`${origin}/api/cases`, { headers: { cookie } })) };
  }
  const [owner, finder, outsider] = await Promise.all([session(), session(), session()]);
  const lost = await (await owner.post('cases', {
    kind: 'lost', input: { ...base, lossWindow: { start: time - 180_000, end: time - 120_000 } },
  })).json() as { id: string };
  const found = await (await finder.post('cases', {
    kind: 'found', input: { ...base, foundAt: time - 60_000 },
    privateEvidence: { mark: correct[0], detail: correct[1], noInventoryLabel: true },
  })).json() as { id: string };
  await service.idle();
  const pair = { lostId: lost.id, foundId: found.id };
  return { owner, finder, outsider, pair, service, time: () => time, advance: (ms: number) => { time += ms; } };
}

it('takes two participants from a match to a completed pickup while keeping evidence private', async () => {
  const { owner, finder, outsider, pair, service, time } = await setup();
  expect((await outsider.post('recovery', { ...pair, action: 'status' })).status).toBe(422);
  expect((await owner.post('recovery', { ...pair, action: 'status' }, 'https://outside.test')).status).toBe(403);
  const questionResponse = await owner.post('recovery', { ...pair, action: 'status' });
  const challenge = recoveryView.parse(await questionResponse.json());
  expect(challenge.questions).toHaveLength(3);
  expect(JSON.stringify(challenge)).not.toContain(correct[0]);
  expect(await (await outsider.snapshot()).text()).not.toMatch(/Blue star sticker|Small white scratch|noInventoryLabel/);

  expect(recoveryView.parse(await (await owner.post('recovery', {
    ...pair, action: 'verify', answers: ['blue star sticker', 'small white scratch', 'no label'],
  })).json()).status).toBe('verified');
  const forbidden = recoveryView.parse(await (await finder.post('recovery', { ...pair, action: 'issue' })).json());
  expect(forbidden.code).toBeUndefined();
  const issued = recoveryView.parse(await (await owner.post('recovery', { ...pair, action: 'issue' })).json());
  const previous = issued.code;
  const refreshed = recoveryView.parse(await (await owner.post('recovery', { ...pair, action: 'issue' })).json());
  const code = refreshed.code;
  expect(code).toMatch(/^[a-f0-9]{64}$/);
  expect((await finder.post('recovery', { ...pair, action: 'confirm', code: previous })).status).toBe(422);
  expect(recoveryView.parse(await (await owner.post('recovery', { ...pair, action: 'confirm', code })).json()).status).toBe('unavailable');

  const returns = await Promise.all([finder.post('recovery', { ...pair, action: 'confirm', code }),
    finder.post('recovery', { ...pair, action: 'confirm', code })]);
  for (const result of returns) expect(recoveryView.parse(await result.json()).status).toBe('complete');
  const publicAfter = await (await outsider.snapshot()).text();
  expect(publicAfter).toContain('"recovered":true');
  expect(publicAfter).not.toContain(code ?? 'never-issued');
  const laterReport = await outsider.post('cases', {
    kind: 'lost', input: { ...base, lossWindow: { start: time() - 180_000, end: time() - 120_000 } },
  });
  const later = await laterReport.json() as { id: string };
  await service.idle();
  const laterView = await (await outsider.snapshot()).json() as { matches: Record<string, unknown> };
  expect(laterView.matches[later.id]).toBeUndefined();
  const ownerAfter = await (await owner.snapshot()).text();
  expect(ownerAfter.match(/Pickup confirmed\. The item was returned\./g)).toHaveLength(1);
});

it('counts a guessed decoy as a failure, locks attempts and rejects expired codes', async () => {
  const { owner, finder, pair, advance } = await setup();
  for (let n = 0; n < 3; n += 1) {
    const response = await owner.post('recovery', { ...pair, action: 'verify', answers: [correct[0], correct[1], 'A12'] });
    const current = recoveryView.parse(await response.json());
    expect(current.attemptsRemaining).toBe(2 - n);
  }
  const locked = await owner.post('recovery', { ...pair, action: 'verify', answers: correct });
  expect(recoveryView.parse(await locked.json()).status).toBe('locked');
  advance(31 * 60_000);
  await owner.post('recovery', { ...pair, action: 'verify', answers: correct });
  const issued = recoveryView.parse(await (await owner.post('recovery', { ...pair, action: 'issue' })).json());
  advance(16 * 60_000);
  expect((await finder.post('recovery', { ...pair, action: 'confirm', code: issued.code })).status).toBe(422);
});
