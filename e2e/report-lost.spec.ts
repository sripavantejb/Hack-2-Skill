import { expect, test } from './fixtures';

test('maps the owner day and creates the case', async ({ page }) => {
  await page.goto('/report-lost');
  await page.getByLabel('Item name').fill('Canvas tote z6');
  await page.getByLabel('Category').selectOption('Bags');
  await page.getByLabel('Description').fill('Canvas tote z6 with a short shoulder strap.');
  await page.getByRole('button', { name: 'Continue to location' }).click();
  await page.getByLabel('Last known location').selectOption({ label: 'Central Library' });
  await page.getByLabel(/Last seen date and time/).fill('2026-12-08T09:00');
  await page.getByLabel('Describe your day').fill('library at 10, cafeteria at 1, north gate at 4pm');
  await page.getByRole('button', { name: 'Map my day' }).click();
  const stops = page.getByRole('list').filter({ hasText: 'Central Library' });
  await expect(stops.getByRole('listitem').nth(0)).toContainText('Central Library');
  await expect(stops.getByRole('listitem').nth(1)).toContainText('Student Cafeteria');
  await expect(stops.getByRole('listitem').nth(2)).toContainText('North Gate');
  await page.getByRole('button', { name: 'Review report' }).click();
  await page.getByRole('button', { name: 'File report' }).click();
  await expect(page.getByRole('heading', { name: 'Canvas tote z6' })).toBeVisible();
});
