import { webcrypto } from 'node:crypto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { createMemoryRepository } from '../src/services/memoryRepository';

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('maps natural-language lost itinerary notes and unlocks the Precinct Admin console', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const repository = createMemoryRepository();
  render(<MemoryRouter initialEntries={['/report-lost']}><App repository={repository} /></MemoryRouter>);

  fireEvent.change(screen.getByLabelText('Item name'), { target: { value: 'Campus ID badge' } });
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Accessories' } });
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Blue campus lanyard with smartcard badge holder.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue to location' }));

  fireEvent.click(screen.getByText('Add route stops'));
  fireEvent.change(screen.getByLabelText('Describe your day'), { target: { value: 'library at 10, cafeteria at 1, north gate at 4pm' } });
  fireEvent.click(screen.getByRole('button', { name: 'Map my day' }));
  await waitFor(() => expect(screen.getByText(/Central Library \(10\) → Student Cafeteria/)).toBeTruthy());

  fireEvent.click(screen.getByRole('link', { name: 'Precinct admin' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Admin privileges');

  fireEvent.click(screen.getByRole('button', { name: 'Demo admin preview' }));
  expect(await screen.findByRole('heading', { name: 'Weekly insight' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: /Unclaimed after 30 days/ })).toBeTruthy();
  expect(screen.getByRole('heading', { name: /Suspicious claims/ })).toBeTruthy();
});

it('renders a pickup QR code and Good Samaritan badge when completing recovery', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  vi.stubGlobal('crypto', webcrypto);
  render(<MemoryRouter initialEntries={['/recover/demo-33/demo-37']}><App repository={createMemoryRepository()} /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText(/Describe a distinctive mark/), { target: { value: 'Blue star sticker' } });
  fireEvent.change(screen.getByLabelText(/Describe another distinctive detail/), { target: { value: 'Small white scratch' } });
  fireEvent.change(screen.getByLabelText(/What text is on the campus inventory label/), { target: { value: 'No label' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify ownership' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Get pickup code' }));
  expect(await screen.findByRole('img', { name: 'One-time pickup verification QR code' })).toBeTruthy();
  const code = screen.getByLabelText('Pickup code').textContent ?? '';
  fireEvent.change(screen.getByLabelText('Owner’s pickup code'), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm pickup' }));
  expect(await screen.findByText(/Good Samaritan badge awarded/)).toBeTruthy();
});
