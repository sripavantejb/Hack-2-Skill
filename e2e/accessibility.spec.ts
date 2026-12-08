import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { fileReport, suspectCard, waitForScan } from './support';

async function expectAccessible(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((violation) => violation.impact === 'serious' || violation.impact === 'critical');
  expect(serious, JSON.stringify(serious.map((item) => item.id))).toEqual([]);
}

test('has no serious accessibility violations on the campus pages', async ({ page, finderPage }) => {
  await page.goto('/');
  await expectAccessible(page);
  for (const path of ['/report-found', '/report-lost', '/alerts', '/precinct']) {
    await page.goto(path);
    await expectAccessible(page);
  }
  await fileReport(page, 'lost', 'Keyboard satchel z7', '2026-12-08T09:00');
  await expectAccessible(page);
  await fileReport(finderPage, 'found', 'Keyboard satchel z7', '2026-12-08T10:00');
  await waitForScan(finderPage);
  await finderPage.getByRole('link', { name: 'Manage pickup' }).click();
  await expectAccessible(finderPage);
});

test('completes a claim with the keyboard and keeps focus visible', async ({ page, finderPage }) => {
  await fileReport(finderPage, 'found', 'Keyboard satchel z8', '2026-12-08T10:00');
  await waitForScan(finderPage);
  await fileReport(page, 'lost', 'Keyboard satchel z8', '2026-12-08T09:00');
  await waitForScan(page);
  await suspectCard(page, 'Keyboard satchel z8').getByRole('link', { name: 'Verify ownership' }).click();
  const fields = [/sticker/i, /scratch|scuff/i, /inventory label/i];
  const answers = ['zxq-comet-77', 'plinth-mark-42', 'There is no such label'];
  for (const [index, pattern] of fields.entries()) {
    const box = page.getByRole('textbox', { name: pattern });
    for (let step = 0; step < 40 && !(await box.evaluate((element) => element === document.activeElement)); step += 1) {
      await page.keyboard.press('Tab');
    }
    const outline = await box.evaluate((element) => getComputedStyle(element).outlineStyle);
    expect(outline).not.toBe('none');
    await page.keyboard.type(answers[index] ?? '');
  }
  const submit = page.getByRole('button', { name: 'Verify ownership' });
  for (let step = 0; step < 15 && !(await submit.evaluate((element) => element === document.activeElement)); step += 1) {
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Ownership verified' })).toBeVisible();
});
