import { expect, test } from './fixtures';
import { fileReport, waitForScan } from './support';

test('shows the owner a scored suspect and the reasons', async ({ page, finderPage }) => {
  await fileReport(finderPage, 'found', 'Indigo satchel z9', '2026-12-08T10:00');
  await waitForScan(finderPage);
  await fileReport(page, 'lost', 'Indigo satchel z9', '2026-12-08T09:00');
  await waitForScan(page);
  await expect(page.getByText(/Match confidence \d+%/)).toBeVisible();
  await expect(page.getByRole('list').filter({ hasText: /visual|description|location|time/i })).toBeVisible();
});
