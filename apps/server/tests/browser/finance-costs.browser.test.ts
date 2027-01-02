import { FINANCE_COSTS_PAGE_TEST_ID } from '@cod/plugin-finance';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';

const RENT = `Shop rent ${Date.now().toString(36)}`;
const DESKTOP = { width: 1280, height: 800 };

const dialogOf = (page: Page) => page.getByTestId('finance-dialog');
const rentIn = (page: Page, testId: string) =>
  page.getByTestId(testId).filter({ visible: true }).filter({ hasText: RENT });

async function choose(page: Page, field: string, option: string): Promise<void> {
  await dialogOf(page).getByRole('combobox', { name: field, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function press(page: Page, button: string): Promise<void> {
  await dialogOf(page).getByRole('button', { name: button, exact: true }).click();
  await dialogOf(page).waitFor({ state: 'detached' });
}

async function addRent(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add a cost', exact: true }).click();
  await choose(page, 'What it is for', 'Rent');
  await dialogOf(page).getByRole('textbox', { name: 'Name' }).fill(RENT);
  await dialogOf(page).getByLabel('Amount', { exact: true }).fill('20000');
  await choose(page, 'How often', 'Every month');
  await choose(page, 'Paid from', 'Not from a wallet');
  await dialogOf(page).getByText('1 payment is recorded now.').waitFor();
  await press(page, 'Add a cost');
}

async function changeRent(page: Page): Promise<void> {
  await rentIn(page, 'finance-cost')
    .getByRole('button', { name: /^More actions/ })
    .click();
  await page.getByRole('menuitem', { name: 'Change the amount', exact: true }).click();
  await dialogOf(page).getByLabel('New amount').fill('22000');
  await press(page, 'Save');
}

async function correctPayment(page: Page): Promise<void> {
  await rentIn(page, 'finance-cost-entry')
    .getByRole('button', { name: /^Correct/ })
    .click();
  await dialogOf(page).getByLabel('It really was').fill('18000');
  await dialogOf(page).getByRole('textbox', { name: /^Note/ }).fill('The landlord gave 2000 back');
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
    const cost = rentIn(page, 'finance-cost');
    const payment = rentIn(page, 'finance-cost-entry');

    await addRent(page);
    await expect.poll(() => cost.innerText()).toMatch(/20.000/);
    await expect.poll(() => payment.innerText()).toMatch(/20.000/);

    await changeRent(page);
    await expect.poll(() => cost.innerText()).toMatch(/22.000/);
    expect(await payment.innerText()).not.toMatch(/22.000/);

    await correctPayment(page);
    await expect.poll(() => payment.innerText()).toMatch(/18.000/);
    expect(await payment.innerText()).toMatch(/First recorded:.*20.000/);
    expect(await cost.innerText()).toMatch(/22.000/);
  });
});
