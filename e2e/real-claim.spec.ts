import { expect, test } from './fixtures';
import { answerClaim, fileReport, suspectCard, waitForScan } from './support';

test('verifies the owner and announces the claim', async ({ page, finderPage }) => {
  await fileReport(finderPage, 'found', 'Cobalt backpack z3', '2026-12-08T10:00');
  await waitForScan(finderPage);
  await fileReport(page, 'lost', 'Cobalt backpack z3', '2026-12-08T09:00');
  await waitForScan(page);
  await suspectCard(page, 'Cobalt backpack z3').getByRole('link', { name: 'Verify ownership' }).click();
  await answerClaim(page, 'zxq-comet-77', 'plinth-mark-42', 'There is no such label');
  await expect(page.getByRole('heading', { name: 'Ownership verified' })).toBeVisible();
  await page.goto('/alerts');
  await expect(page.getByRole('status').filter({ hasText: 'Claim verified' })).toBeVisible();
});
