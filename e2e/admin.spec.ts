import { expect, test } from './fixtures';

test('shows the precinct map, insight, donation queue and suspicious claims', async ({ page }) => {
  await page.goto('/precinct');
  await expect(page.getByRole('heading', { name: 'Campus hotspot density' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Weekly insight' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Unclaimed after 30 days/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Suspicious claims/ })).toBeVisible();
});
