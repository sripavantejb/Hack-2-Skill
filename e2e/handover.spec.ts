import { expect, test } from './fixtures';
import { answerClaim, fileReport, waitForScan } from './support';

test('hands the item over once and rejects the used code', async ({ page, finderPage }) => {
  await fileReport(finderPage, 'found', 'Violet satchel z4', '2026-12-08T10:00');
  await waitForScan(finderPage);
  await fileReport(page, 'lost', 'Violet satchel z4', '2026-12-08T09:00');
  await waitForScan(page);
  await page.getByRole('link', { name: 'Verify ownership' }).click();
  await answerClaim(page, 'zxq-comet-77', 'plinth-mark-42', 'There is no such label');
  await page.getByRole('button', { name: 'Get pickup code' }).click();
  await expect(page.getByText('Central Library Front Desk')).toBeVisible();
  await expect(page.getByRole('img', { name: 'One-time pickup verification QR code' })).toBeVisible();
  const code = await page.getByLabel('Pickup code', { exact: true }).innerText();
  await finderPage.goto('/');
  await finderPage.getByRole('link', { name: /Violet satchel z4, found/ }).click();
  await finderPage.getByRole('link', { name: 'Manage pickup' }).click();
  await finderPage.getByLabel(/Owner.s pickup code/).fill(code);
  await finderPage.getByRole('button', { name: 'Confirm pickup' }).click();
  await expect(finderPage.getByRole('heading', { name: 'Pickup confirmed' })).toBeVisible();
  await expect(finderPage.getByRole('status').filter({ hasText: 'Good Samaritan' })).toBeVisible();
  await finderPage.getByLabel(/Owner.s pickup code/).fill(code);
  await finderPage.getByRole('button', { name: 'Confirm pickup' }).click();
  await expect(finderPage.getByRole('alert')).toContainText('already used');
});
