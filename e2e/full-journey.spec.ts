import { expect, test } from './fixtures';
import { answerClaim, fileReport, suspectCard, waitForScan } from './support';

test('runs the campus return from the first report to a closed case', async ({ page, finderPage, impostorPage }) => {
  await fileReport(finderPage, 'found', 'Olive messenger z1', '2026-12-08T10:00');
  await waitForScan(finderPage);
  await fileReport(page, 'lost', 'Olive messenger z1', '2026-12-08T09:00');
  await waitForScan(page);
  await expect(suspectCard(page, 'Olive messenger z1').getByText(/Match confidence \d+%/)).toBeVisible();
  await fileReport(impostorPage, 'lost', 'Olive messenger z1', '2026-12-08T09:00');
  await waitForScan(impostorPage);
  await suspectCard(impostorPage, 'Olive messenger z1').getByRole('link', { name: 'Verify ownership' }).click();
  await answerClaim(impostorPage, 'guess', 'guess', 'invented');
  await expect(impostorPage.getByRole('alert')).toBeVisible();
  await suspectCard(page, 'Olive messenger z1').getByRole('link', { name: 'Verify ownership' }).click();
  await answerClaim(page, 'zxq-comet-77', 'plinth-mark-42', 'There is no such label');
  await page.getByRole('button', { name: 'Get pickup code' }).click();
  const code = await page.getByRole('status', { name: /Pickup code/ }).innerText();
  const recoveryUrl = page.url();
  await finderPage.goto(recoveryUrl);
  await finderPage.getByLabel(/Owner.s pickup code/).fill(code);
  await finderPage.getByRole('button', { name: 'Confirm pickup' }).click();
  await expect(finderPage.getByRole('heading', { name: 'Pickup confirmed' })).toBeVisible();
  await expect(finderPage.getByRole('status').filter({ hasText: 'Good Samaritan' })).toBeVisible();
});
