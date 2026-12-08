import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../src/App';
import { createMemoryRepository } from '../src/services/memoryRepository';

beforeEach(() => { vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function open(path: string): ReturnType<typeof createMemoryRepository> {
  const repository = createMemoryRepository({ seeded: false, id: () => 'report-1' });
  render(<MemoryRouter initialEntries={[path]}><App repository={repository} /></MemoryRouter>);
  return repository;
}

function completeItemDetails(): void {
  fireEvent.change(screen.getByLabelText('Item name'), { target: { value: 'Blue canvas bag' } });
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Bags' } });
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'A light blue canvas backpack with a side pocket.' } });
}

describe('report intake pages', () => {
  it('reports date ordering errors before filing a lost report', async () => {
    open('/report-lost');
    completeItemDetails();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to location' }));
    fireEvent.click(screen.getByLabelText('I only know a time range'));
    fireEvent.change(screen.getByLabelText('Last known location'), { target: { value: 'library' } });
    fireEvent.change(screen.getByLabelText('Earliest possible time (IST)'), { target: { value: '2025-12-01T11:00' } });
    const latest = screen.getByLabelText('Latest possible time (IST)');
    fireEvent.change(latest, { target: { value: '2025-12-01T10:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review report' }));
    expect(screen.getByRole('alert').textContent).toMatch(/highlighted fields/);
    expect(latest.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(latest, { target: { value: '2025-12-01T12:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review report' }));
    fireEvent.click(screen.getByRole('button', { name: 'File report' }));
    expect((await screen.findByText('Your report was filed.')).getAttribute('role')).toBe('status');
  });

  it('files a found report and shows its case receipt and notebook', async () => {
    open('/report-found');
    completeItemDetails();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to location' }));
    fireEvent.change(screen.getByLabelText('Found at'), { target: { value: 'sports' } });
    fireEvent.change(screen.getByLabelText('Date and time found (IST)'), { target: { value: '2025-12-01T14:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review report' }));
    expect(screen.getByRole('heading', { name: 'Review your report' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'File report' }));
    expect(await screen.findByRole('heading', { name: 'Blue canvas bag' })).toBeTruthy();
    expect(screen.getByText('Case #0043')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Detective’s Notebook' })).toBeTruthy();
  });

  it('retains entered details when editing review and carries ordered route stops to the saved case', async () => {
    const repository = open('/report-lost');
    const submit = vi.spyOn(repository, 'submitLost');
    completeItemDetails();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to location' }));
    fireEvent.change(screen.getByLabelText('Last known location'), { target: { value: 'library' } });
    fireEvent.change(screen.getByLabelText('Last seen date and time (IST)'), { target: { value: '2025-12-01T14:00' } });
    fireEvent.click(screen.getByText('Add route stops'));
    const stop = screen.getByLabelText(/Next stop on your route/);
    fireEvent.change(stop, { target: { value: 'sports' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add stop' }));
    fireEvent.change(stop, { target: { value: 'engineering' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add stop' }));
    fireEvent.click(screen.getByRole('button', { name: 'Review report' }));
    expect(screen.getByText(/Sports Complex → Engineering Block/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit item' }));
    expect((screen.getByLabelText('Item name') as HTMLInputElement).value).toBe('Blue canvas bag');
    fireEvent.change(screen.getByLabelText('Item name'), { target: { value: 'Blue canvas backpack' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue to location' }));
    expect((screen.getByLabelText('Last known location') as HTMLSelectElement).value).toBe('library');
    fireEvent.click(screen.getByRole('button', { name: 'Review report' }));
    fireEvent.click(screen.getByRole('button', { name: 'File report' }));
    await waitFor(() => expect(submit).toHaveBeenCalledOnce());
    const input = submit.mock.calls[0]?.[0];
    expect(input?.route?.map(({ name }) => name)).toEqual(['Sports Complex', 'Engineering Block']);
    expect(input?.lossWindow.start).toBe(input?.lossWindow.end);
    expect(await screen.findByRole('heading', { name: 'Blue canvas backpack' })).toBeTruthy();
  });

  it('keeps optional ownership clues on the review step and does not file partial clues', async () => {
    const repository = open('/report-found');
    const submit = vi.spyOn(repository, 'submitFound');
    completeItemDetails();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to location' }));
    fireEvent.change(screen.getByLabelText('Found at'), { target: { value: 'sports' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use current time' }));
    fireEvent.click(screen.getByRole('button', { name: 'Review report' }));
    expect(screen.queryByLabelText('Distinctive mark')).toBeNull();
    fireEvent.click(screen.getByLabelText(/Add private ownership clues/));
    fireEvent.change(screen.getByLabelText('Distinctive mark'), { target: { value: 'Small star sticker' } });
    fireEvent.click(screen.getByRole('button', { name: 'File report' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Enter both clues');
    await waitFor(() => expect(submit).not.toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Another identifying detail'), { target: { value: 'Silver clasp' } });
    fireEvent.click(screen.getByLabelText(/I checked and the item has no campus inventory label/));
    fireEvent.click(screen.getByRole('button', { name: 'File report' }));
    await waitFor(() => expect(submit).toHaveBeenCalledOnce());
    expect(submit.mock.calls[0]?.[2]).toEqual({ mark: 'Small star sticker', detail: 'Silver clasp', noInventoryLabel: true });
    expect(await screen.findByRole('heading', { name: 'Blue canvas bag' })).toBeTruthy();
  }, 15000);

});
