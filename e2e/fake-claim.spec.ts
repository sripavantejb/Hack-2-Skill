import { expect, test } from './fixtures';
import { answerClaim, fileReport, suspectCard, waitForScan } from './support';

test('locks an impostor and shows the attempt on the precinct dashboard', async ({ page, finderPage, impostorPage }) => {
  await fileReport(finderPage, 'found', 'Amber tote z2', '2026-12-08T10:00');
  await waitForScan(finderPage);
  await fileReport(impostorPage, 'lost', 'Amber tote z2', '2026-12-08T09:00');
  await waitForScan(impostorPage);
  await suspectCard(impostorPage, 'Amber tote z2').getByRole('link', { name: 'Verify ownership' }).click();
  await answerClaim(impostorPage, 'wrong sticker', 'wrong scratch', 'invented label');
  await expect(impostorPage.getByRole('alert')).toContainText(/didn’t verify ownership/);
  await answerClaim(impostorPage, 'still wrong', 'still wrong', 'made up');
  await expect(impostorPage.getByRole('heading', { name: 'Verification paused' })).toBeVisible();
  await page.goto('/precinct');
  await expect(page.getByRole('heading', { name: /Suspicious claims/ })).toBeVisible();
  await expect(page.getByText(/locked/)).toBeVisible();
});
