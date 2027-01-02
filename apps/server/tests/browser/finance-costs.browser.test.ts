import { FINANCE_COSTS_PAGE_TEST_ID } from '@cod/plugin-finance';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addRentOfProduct, correctRent, costIn, dialogOf, press } from './costs-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';

const RENT = `Shop rent ${Date.now().toString(36)}`;
const DESKTOP = { width: 1280, height: 800 };

async function changeRent(page: Page): Promise<void> {
  await costIn(page, 'finance-cost', RENT)
    .getByRole('button', { name: /^More actions/ })
    .click();
  await page.getByRole('menuitem', { name: 'Change the amount', exact: true }).click();
  await dialogOf(page).getByLabel('New amount').fill('22000');
  await press(page, 'Save');
}

describe('the costs page', () => {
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

  it('adds a monthly rent, changes what comes next, and corrects what was already paid', async () => {
    await page.goto(`${DASHBOARD_URL}/finance/costs`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId(FINANCE_COSTS_PAGE_TEST_ID).getByRole('tab', { selected: true }).waitFor();
    const cost = costIn(page, 'finance-cost', RENT);
    const payment = costIn(page, 'finance-cost-entry', RENT);

    const product = await addRentOfProduct(page, RENT);
    await expect.poll(() => cost.innerText()).toContain(product);
    await expect.poll(() => cost.innerText()).toMatch(/20.000/);
    await expect.poll(() => payment.innerText()).toMatch(/20.000/);
    expect(await payment.innerText()).toMatch(/By \S/);

    await changeRent(page);
    await expect.poll(() => cost.innerText()).toMatch(/22.000/);
    expect(await payment.innerText()).not.toMatch(/22.000/);

    await correctRent(page, RENT);
    await expect.poll(() => payment.innerText()).toMatch(/18.000/);
    expect(await payment.innerText()).toMatch(/First recorded:.*20.000/);
    expect(await cost.innerText()).toMatch(/22.000/);
  });

  it('opens the history of the rent, goes back, and keeps to the costs without a wallet', async () => {
    const cost = costIn(page, 'finance-cost', RENT);
    await cost.getByRole('button', { name: /^More actions/ }).click();
    await page.getByRole('menuitem', { name: 'History', exact: true }).click();

    const heading = page.getByRole('heading', { name: new RegExp(`History of .*${RENT}`) });
    await heading.waitFor();
    expect(new URL(page.url()).searchParams.has('cost')).toBe(true);
    expect(await cost.count()).toBe(0);
    await costIn(page, 'finance-cost-entry', RENT).waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await heading.waitFor();

    await page.getByRole('button', { name: 'Back to all costs', exact: true }).click();
    await cost.waitFor();

    await page.goto(`${DASHBOARD_URL}/finance/costs?tab=costs&wallet=none&due=90`, { waitUntil: 'domcontentloaded' });
    await cost.waitFor();
    expect(await cost.innerText()).toContain('Not from a wallet');
    await page
      .getByRole('combobox', { name: 'Paid from', exact: true })
      .filter({ hasText: 'Not from a wallet' })
      .waitFor();
  });
});
