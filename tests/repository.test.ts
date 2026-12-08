import { describe, expect, it, vi } from 'vitest';
import { campusLocations } from '../src/config';
import { createMemoryRepository } from '../src/services/memoryRepository';

const now = Date.UTC(2026, 11, 8, 10);
const details = {
  title: 'Black Sony headphones', category: 'Electronics' as const,
  description: 'Black Sony wireless over ear headphones with a matte shell',
  location: campusLocations.library,
};

describe('memory repository', () => {
  it('seeds six found and four lost cases with safe summaries', () => {
    const snapshot = createMemoryRepository({ now: () => now }).getSnapshot();
    expect(snapshot.cases.filter((item) => item.kind === 'found')).toHaveLength(6);
    expect(snapshot.cases.filter((item) => item.kind === 'lost')).toHaveLength(4);
    expect(snapshot.matchCount).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(snapshot)).not.toMatch(/descriptionTerms|reporterId|secretClues|imageDescriptor/);
  });

  it('updates both report views and emits participant alerts without reanalysing photos', async () => {
    let id = 0;
    const describePhoto = vi.fn(async () => [1, ...new Array<number>(63).fill(0)]);
    const repository = createMemoryRepository({ now: () => now, seeded: false, id: () => String(++id), describePhoto });
    const listener = vi.fn();
    const unsubscribe = repository.subscribe(listener);
    const photo = new File(['demo'], 'private.png', { type: 'image/png' });
    const lost = await repository.submitLost({ ...details, lossWindow: { start: now - 120_000, end: now - 90_000 } }, photo);
    const found = await repository.submitFound({ ...details, foundAt: now - 5_000 }, photo);
    const snapshot = repository.getSnapshot();
    expect(snapshot.matches[lost.id]?.[0]?.relatedCase.id).toBe(found.id);
    expect(snapshot.matches[found.id]?.[0]?.relatedCase.id).toBe(lost.id);
    expect(snapshot.alerts).toHaveLength(2);
    expect(snapshot.events.some((event) => event.type === 'notification_created')).toBe(true);
    expect(describePhoto).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    expect(JSON.stringify(snapshot)).not.toContain('private.png');
  });

  it('does not publish a case on invalid data or photo failure', async () => {
    const describePhoto = vi.fn(async () => { throw new Error('Unreadable photo'); });
    const repository = createMemoryRepository({ now: () => now, seeded: false, describePhoto });
    const original = repository.getSnapshot();
    await expect(repository.submitFound({ ...details, foundAt: now + 1 })).rejects.toThrow('time');
    await expect(repository.submitFound({ ...details, foundAt: now }, new File(['bad'], 'bad.png')))
      .rejects.toThrow('Unreadable photo');
    expect(repository.getSnapshot()).toBe(original);
    expect(describePhoto).toHaveBeenCalledOnce();
  });
});
