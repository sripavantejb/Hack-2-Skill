import { webcrypto } from 'node:crypto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { createMemoryRepository } from '../src/services/memoryRepository';

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('guides a browser judge through the seeded verification and return without provider credentials', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  vi.stubGlobal('crypto', webcrypto);
  render(<MemoryRouter><App repository={createMemoryRepository()} /></MemoryRouter>);
  fireEvent.click(screen.getByRole('link', { name: 'Try the sample case' }));
  fireEvent.click(screen.getByRole('link', { name: 'Verify ownership' }));
  const mark = await screen.findByLabelText(/Describe a distinctive mark/);
  fireEvent.change(mark, { target: { value: 'Blue star sticker' } });
  fireEvent.change(screen.getByLabelText(/Describe another distinctive detail/), { target: { value: 'Small white scratch' } });
  fireEvent.change(screen.getByLabelText(/What text is on the campus inventory label/), { target: { value: 'No label' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify ownership' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Get pickup code' }));
  await waitFor(() => expect(screen.getByRole('status', { name: /Pickup code/ }).textContent).toMatch(/^[a-f0-9]{64}$/));
  const code = screen.getByRole('status', { name: /Pickup code/ }).textContent ?? '';
  fireEvent.change(screen.getByLabelText('Owner’s pickup code'), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm pickup' }));
  expect(await screen.findByRole('heading', { name: 'Item recovered' })).toBeTruthy();
  fireEvent.click(screen.getByRole('link', { name: 'View recovered case' }));
  expect(await screen.findByText('Recovered', { exact: true })).toBeTruthy();
});
