import {
  PROFIT_ADS_PAGE,
  PROFIT_PRODUCTS_PAGE,
  PROFIT_REPORT_PAGE_TEST_ID,
  PROFIT_WILAYAS_PAGE,
} from '@cod/plugin-profit';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { createProduct } from './inventory-fixtures';
import { dispatchedOrders, parcelEnds } from './returns-fixtures';
import {
  acceptInvitation,
  inviteWithRoleNamed,
  loginAsInvitee,
  SELECTED_CHANNEL_KEY,
  uniqueEmail,
} from './team-fixtures';

const runId = Date.now().toString(36);
const PRODUCT = `Profit shirt ${runId}`;
const MEMBER_EMAIL = uniqueEmail('profit');
const DESKTOP = { width: 1280, height: 800 };
const TODAY = '?days=today';

const rowOf = (page: Page, testId: string, text: string) =>
  page.getByTestId(testId).filter({ visible: true }).filter({ hasText: text });
const openToday = (page: Page, path: string) =>
  page.goto(`${DASHBOARD_URL}${path}${TODAY}`, { waitUntil: 'domcontentloaded' });

describe('the profit of a product', () => {
  let browser: Browser;
  let page: Page;
  let storeToken = '';

  beforeAll(async () => {
    browser = await chromium.launch();
    page = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
    storeToken = (await page.evaluate((key) => localStorage.getItem(key), SELECTED_CHANNEL_KEY)) ?? '';
    const [variant] = (await createProduct(page, PRODUCT)).variants;
    if (variant === undefined) throw new Error('The product was created without a variant');
    const [order] = await dispatchedOrders(browser, page, `Courier ${runId}`, [
      { name: `Amina ${runId}`, items: [{ variantId: variant.id, quantity: 1 }] },
    ]);
    if (order === undefined) throw new Error('No order was dispatched');
    await parcelEnds(page, order, 'deliver');
    await inviteWithRoleNamed(page, MEMBER_EMAIL, `Profit viewer ${runId}`, ['finance.profit.view']);
    await acceptInvitation(browser, MEMBER_EMAIL);
  }, 300_000);

  afterAll(async () => {
    await removeAccountsNamed(page, runId);
    await browser.close();
  });

  it('opens from the report with its days, then by wilaya and by ad', async () => {
    await openToday(page, '/finance');
    await page
      .getByTestId(PROFIT_REPORT_PAGE_TEST_ID)
      .getByRole('link', { name: 'Profit per product', exact: true })
      .click();
    await page.getByTestId(PROFIT_PRODUCTS_PAGE.testId).waitFor();
    const product = rowOf(page, 'profit-product', PRODUCT);
    await expect.poll(() => product.innerText()).toMatch(/2.500/);
    expect(page.url()).toContain('days=today');

    await product.getByRole('link', { name: /^Wilayas/ }).click();
    const wilayas = page.getByTestId(PROFIT_WILAYAS_PAGE.testId);
    await wilayas.getByRole('heading', { name: PRODUCT }).waitFor();
    expect(await rowOf(page, 'profit-wilaya', 'Alger').innerText()).toMatch(/2.500/);

    await wilayas.getByRole('link', { name: 'Ads', exact: true }).click();
    await page.getByTestId(PROFIT_ADS_PAGE.testId).getByRole('heading', { name: PRODUCT }).waitFor();
    await rowOf(page, 'profit-ad', 'Not from an ad').waitFor();
    expect(page.url()).toContain('days=today');
  });

  it('asks for a product first, and opens the one chosen', async () => {
    await openToday(page, '/finance/wilayas');
    await page.getByRole('heading', { name: 'Choose a product', exact: true }).waitFor();

    await page.getByRole('link', { name: PRODUCT, exact: true }).click();

    const chosen = page.getByTestId(PROFIT_WILAYAS_PAGE.testId).getByRole('heading', { name: PRODUCT });
    await chosen.waitFor();
    expect(await chosen.isVisible()).toBe(true);
  });

  it('shows no profit to a member who may not see buy prices, and says which permission does', async () => {
    const member = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsInvitee(member, MEMBER_EMAIL);
    await member.evaluate(
      ([key, token]) => {
        localStorage.setItem(key, token);
      },
      [SELECTED_CHANNEL_KEY, storeToken] as const,
    );

    await openToday(member, '/finance/products');
    await rowOf(member, 'profit-product', PRODUCT).waitFor();
    const columns = await member.getByRole('columnheader').allInnerTexts();
    const text = await member.getByTestId(PROFIT_PRODUCTS_PAGE.testId).innerText();
    await member.context().close();

    expect(columns).toEqual(['Product', 'Delivery rate', 'Collected for goods', 'Actions']);
    expect(text).toContain('See purchase prices');
    expect(text).not.toMatch(/Losing money|Spread shared costs/);
  });
});
