import type { Page } from '@playwright/test';
import { test as base } from '@playwright/test';

interface Fixtures {
  finderPage: Page;
  impostorPage: Page;
}

async function freshPage(browser: { newContext: () => Promise<{ newPage: () => Promise<Page>; close: () => Promise<void> }> }, use: (page: Page) => Promise<void>): Promise<void> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await use(page);
  await context.close();
}

/** Separate browser contexts so each person gets their own anonymous session cookie. */
export const test = base.extend<Fixtures>({
  finderPage: async ({ browser }, use) => { await freshPage(browser, use); },
  impostorPage: async ({ browser }, use) => { await freshPage(browser, use); },
});

export { expect } from '@playwright/test';
