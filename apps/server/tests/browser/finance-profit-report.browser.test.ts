import { PROFIT_REPORT_PAGE_TEST_ID } from '@cod/plugin-profit';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addRent, correctRent, costIn } from './costs-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';

const RENT = `Depot rent ${Date.now().toString(36)}`;
const DESKTOP = { width: 1280, height: 800 };

async function openCosts(page: Page): Promise<void> {
  await page.goto(`${DASHBOARD_URL}/finance/costs`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Add a cost', exact: true }).waitFor();
}

async function otherCostsToday(page: Page): Promise<number> {
  await page.goto(`${DASHBOARD_URL}/finance?days=today`, { waitUntil: 'domcontentloaded' });
  const row = page
    .getByTestId(PROFIT_REPORT_PAGE_TEST_ID)
    .getByTestId('profit-group')
    .filter({ hasText: 'Other costs' });
  const amount = await row.locator('.tabular-nums').first().innerText();
  return Number(amount.replace(/\D/g, ''));
}

describe('the profit report', () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await chromium.launch();
    page = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
  });

  afterAll(async () => {
    await browser.close();
  });

  it('counts a rent on its day, and what it really was once corrected', async () => {
    const before = await otherCostsToday(page);

    await openCosts(page);
    await addRent(page, RENT);
    const added = await otherCostsToday(page);
    await openCosts(page);
    await correctRent(page, RENT);
    await expect.poll(() => costIn(page, 'finance-cost-entry', RENT).innerText()).toMatch(/18.000/);
    const corrected = await otherCostsToday(page);

    expect([added - before, corrected - before]).toEqual([20_000, 18_000]);
  });

  it('keeps the chosen days in the address and opens them again', async () => {
    await page.goto(`${DASHBOARD_URL}/finance`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('profit-net').waitFor();

    await page.getByRole('tab', { name: 'Last month', exact: true }).click();
    await expect.poll(() => page.url()).toContain('days=last-month');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('profit-net').waitFor();

    expect(await page.getByRole('tab', { name: 'Last month', exact: true }).getAttribute('aria-selected')).toBe('true');
  });
});
