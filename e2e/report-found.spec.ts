import { expect, test } from './fixtures';
import { fileReport, waitForScan } from './support';

test('files a found photo and never prints the hidden clue', async ({ page }) => {
  await fileReport(page, 'found', 'Black pouch z5', '2026-12-08T10:00');
  await expect(page.getByRole('status').filter({ hasText: /Item attributes recorded|match scan is complete/ })).toBeVisible();
  await waitForScan(page);
  await expect(page.getByRole('img', { name: /Folded black item/ })).toBeVisible();
  expect(await page.content()).not.toContain('zxq-comet-77');
  expect(await page.content()).not.toContain('plinth-mark-42');
});
