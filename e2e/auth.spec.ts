import { expect, test } from './fixtures';

test('opens reporting and the precinct with no sign-in', async ({ page }) => {
  await page.goto('/report-found');
  await expect(page).toHaveURL(/\/report-found$/);
  await expect(page.getByLabel('Item name')).toBeVisible();
  await page.goto('/precinct');
  await expect(page.getByRole('heading', { name: 'Precinct admin' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Not authorised' })).toHaveCount(0);
});
