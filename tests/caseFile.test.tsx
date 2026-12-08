import { act, cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { discoverServerRepository } from '../src/services/httpRepository';
import type { CaseSummary } from '../src/domain/types';
import type { RepositorySnapshot } from '../src/services/repository';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('updates a processing case notebook and renders only the published evidence derivative', async () => {
  vi.useFakeTimers();
  const recorded = Date.UTC(2026, 11, 8, 10);
  const base: CaseSummary = {
    id: 'sample-case', caseNumber: 43, kind: 'found', title: 'Canvas bag', category: 'Bags',
    location: 'Central Library', occurredAt: recorded - 1000, createdAt: recorded, phase: 'processing',
  };
  const initial: RepositorySnapshot = {
    cases: [base], matches: {}, alerts: [], matchCount: 0,
    events: [{
      id: 'first', caseId: base.id, at: recorded, agent: 'redactor',
      type: 'step_started', message: 'Redactor is checking the photo for identifying details.',
    }],
  };
  const updated: RepositorySnapshot = {
    ...initial,
    cases: [{
      ...base, phase: 'complete', evidence: {
        url: '/api/evidence/sample-case', alt: 'Redacted evidence photo for a found item in the Bags category',
      },
    }],
    events: [{
      id: 'second', caseId: base.id, at: recorded + 1000, agent: 'notifier',
      type: 'step_completed', message: 'The notification step is complete.',
    }, ...initial.events],
  };
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(initial)).mockResolvedValueOnce(Response.json(updated));
  vi.stubGlobal('fetch', fetch);
  const repository = await discoverServerRepository(true);
  if (!repository) throw new Error('Missing server repository.');
  render(<MemoryRouter initialEntries={['/cases/sample-case']}><App repository={repository} /></MemoryRouter>);
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.getByText(/Investigation in progress/)).toBeTruthy();

  await act(async () => { await vi.advanceTimersByTimeAsync(650); });

  expect(screen.getByRole('img', { name: /Redacted evidence photo/ }).getAttribute('src')).toBe('/api/evidence/sample-case');
  const notebook = screen.getByRole('region', { name: 'Detective’s Notebook' });
  expect(within(notebook).getByRole('status').textContent).toMatch(/notification step is complete/);
  expect(screen.queryByText(/Investigation in progress/)).toBeNull();
});
