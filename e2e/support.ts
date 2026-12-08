import { Buffer } from 'node:buffer';
import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** Files a found or lost report through the same controls a person uses. */
export async function fileReport(page: Page, kind: 'found' | 'lost', title: string, when: string): Promise<void> {
  await page.goto(kind === 'found' ? '/report-found' : '/report-lost');
  await page.getByLabel('Item name').fill(title);
  await page.getByLabel('Category').selectOption('Bags');
  await page.getByLabel('Description').fill(`${title} with a matte shell and a short shoulder strap.`);
  if (kind === 'found') {
    await page.getByLabel('Item photo').setInputFiles({ name: 'item.png', mimeType: 'image/png', buffer: png });
  }
  await page.getByRole('button', { name: 'Continue to location' }).click();
  await page.getByLabel(kind === 'found' ? 'Found at' : 'Last known location').selectOption({ label: 'Central Library' });
  await page.getByLabel(kind === 'found' ? /Date and time found/ : /Last seen date and time/).fill(when);
  if (kind === 'lost') {
    await page.getByLabel('Describe your day').fill('library at 10, cafeteria at 1, north gate at 4pm');
    await page.getByRole('button', { name: 'Map my day' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Central Library' })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Review report' }).click();
  await page.getByRole('button', { name: 'File report' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
}

/** Waits until the case notebook announces that the agent scan finished. */
export async function waitForScan(page: Page): Promise<void> {
  await expect(page.getByRole('status').filter({ hasText: /match scan is complete|Item attributes recorded/ })).toBeVisible();
}

/** Answers the shuffled ownership questions from their visible labels. */
export async function answerClaim(page: Page, sticker: string, scratch: string, decoy: string): Promise<void> {
  await page.getByRole('textbox', { name: /sticker/i }).fill(sticker);
  await page.getByRole('textbox', { name: /scratch|scuff/i }).fill(scratch);
  await page.getByRole('textbox', { name: /inventory label/i }).fill(decoy);
  await page.getByRole('button', { name: 'Verify ownership' }).click();
}
