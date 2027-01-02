import {
  COMMUNE_PANEL_TEST_ID,
  CSV_APPLY_TEST_ID,
  CSV_IMPORT_DIALOG_TEST_ID,
  CSV_IMPORT_FILE_TEST_ID,
  CSV_IMPORT_OPEN_TEST_ID,
  CSV_PREVIEW_TEST_ID,
  CSV_RENEWED_TEST_ID,
  PRICING_NAME_TEST_ID,
  PRICING_RELOAD_TEST_ID,
  PRICING_SAVE_TEST_ID,
  PRICING_STALE_TEST_ID,
  WILAYA_ROW_TEST_ID,
} from '@cod/plugin-delivery-pricing';
import { PRICING_CSV_COLUMNS, WILAYA_CODES } from '@cod/shared';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { adminApi, byTestId } from './store-switcher-fixtures';

const CREATE = 'mutation ($input: DeliveryFeeGroupInput!) { createDeliveryFeeGroup(input: $input) { id } }';
const DELETE = 'mutation ($id: String!) { deleteDeliveryFeeGroup(id: $id) }';
const RAISE = `mutation ($id: String!, $input: DeliveryFeePriceAdjustmentInput!) {
  adjustDeliveryFeeGroupPrices(groupId: $id, input: $input) { id } }`;
/** The query the editor reads its option with. */
const READ_OPERATION = 'DeliveryFeeGroupEditor';
const WILAYA = '16';
const HOME_PRICE = 700;
const RAISED_BY = 50;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };
const OPTION_NAME = `Stale option ${Date.now().toString(36)}`;

const createOption = async (page: Page): Promise<string> => {
  const rates = WILAYA_CODES.map((provinceCode) => ({
    provinceCode,
    homePrice: HOME_PRICE,
    deskPrice: 400,
    deliveryEnabled: true,
    deskEnabled: true,
  }));
  const input = { name: OPTION_NAME, chargeOverweight: false, overweightAllowanceKg: 0, overweightRate: 0, rates };
  return (await adminApi<{ createDeliveryFeeGroup: { id: string } }>(page, CREATE, { input })).createDeliveryFeeGroup
    .id;
};

/** Raises a wilaya's price behind the open editor's back. */
const raiseElsewhere = (page: Page, id: string) =>
  adminApi(page, RAISE, {
    id,
    input: { provinceCodes: [WILAYA], kind: 'amount', value: RAISED_BY, home: true, desk: false },
  });

const wilayaRow = (page: Page) =>
  page.locator(`[data-testid="${WILAYA_ROW_TEST_ID}"][data-province-code="${WILAYA}"]`).filter({ visible: true });
const homePrice = (page: Page) => wilayaRow(page).getByRole('textbox').first();
const notice = (page: Page) => byTestId(page, PRICING_STALE_TEST_ID);
const reload = (page: Page) => byTestId(page, PRICING_RELOAD_TEST_ID);
const communesSave = (page: Page, name: string) =>
  byTestId(page, COMMUNE_PANEL_TEST_ID).getByRole('button', { name, exact: true });
const shoot = (page: Page, name: string) =>
  page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/pricing-stale-${name}.png` });

describe('a pricing save refused as stale (issue 711)', () => {
  let browser: Browser;
  let page: Page;
  let optionId: string;

  const openEditor = async (): Promise<void> => {
    await page.goto(`${DASHBOARD_URL}/stores/active/delivery/pricing/${optionId}`, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => homePrice(page).inputValue()).toBe(String(HOME_PRICE));
  };

  beforeAll(async () => {
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
    optionId = await createOption(page);
  });

  afterEach(async () => {
    await adminApi(page, DELETE, { id: optionId });
    await page.context().close();
  });

  it('stays on the page with the typed changes, until Reload brings the current prices', async () => {
    await openEditor();
    await raiseElsewhere(page, optionId);
    await byTestId(page, PRICING_NAME_TEST_ID).fill('Typed before the refusal');

    await byTestId(page, PRICING_SAVE_TEST_ID).click();

    await notice(page).waitFor();
    await expect(byTestId(page, PRICING_NAME_TEST_ID).inputValue()).resolves.toBe('Typed before the refusal');
    await shoot(page, 'option-en-desktop');
    await reload(page).click();
    await notice(page).waitFor({ state: 'hidden' });
    await expect.poll(() => homePrice(page).inputValue()).toBe(String(HOME_PRICE + RAISED_BY));
    await expect(byTestId(page, PRICING_NAME_TEST_ID).inputValue()).resolves.toBe(OPTION_NAME);
    await expect(page.evaluate(() => document.activeElement === document.body)).resolves.toBe(false);
  });

  it('keeps the notice and the typed changes when the reload itself fails', async () => {
    await openEditor();
    await raiseElsewhere(page, optionId);
    await byTestId(page, PRICING_NAME_TEST_ID).fill('Typed before the refusal');
    await byTestId(page, PRICING_SAVE_TEST_ID).click();
    await notice(page).waitFor();
    let refused = 0;
    await page.route('**/admin-api**', (route) => {
      if (!(route.request().postData() ?? '').includes(READ_OPERATION)) return route.fallback();
      refused += 1;
      return route.abort();
    });

    await reload(page).click();

    await expect.poll(() => refused).toBeGreaterThan(0);
    await expect.poll(() => reload(page).isEnabled()).toBe(true);
    await expect(byTestId(page, PRICING_NAME_TEST_ID).inputValue()).resolves.toBe('Typed before the refusal');
  });

  it('shows above the communes save too, and the communes save again once reloaded', async () => {
    await openEditor();
    await wilayaRow(page).getByRole('button', { name: 'Communes' }).click();
    await communesSave(page, 'Save commune prices').waitFor();
    await raiseElsewhere(page, optionId);

    await communesSave(page, 'Save commune prices').click();

    await notice(page).waitFor();
    await notice(page).scrollIntoViewIfNeeded();
    await shoot(page, 'communes-en-desktop');
    await reload(page).click();
    await notice(page).waitFor({ state: 'hidden' });
    await expect.poll(() => homePrice(page).inputValue()).toBe(String(HOME_PRICE + RAISED_BY));
    await communesSave(page, 'Save commune prices').click();
    await page.getByText('Commune prices saved.').waitFor();
    await expect(notice(page).count()).resolves.toBe(0);
  });

  it('shows a new preview when the prices changed before an import is applied, each price in reading order', async () => {
    await setDisplayLanguage(page, 'ar');
    await openEditor();
    await byTestId(page, CSV_IMPORT_OPEN_TEST_ID).click();
    await byTestId(page, CSV_IMPORT_FILE_TEST_ID).setInputFiles({
      name: 'prices.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        `${PRICING_CSV_COLUMNS.join(',')}\r\nwilaya,${WILAYA},,640,400,true,true`,
      ),
    });
    const homeCell = byTestId(page, CSV_PREVIEW_TEST_ID).locator('tbody td').nth(2);
    await expect.poll(() => homeCell.innerText()).toBe(`${String(HOME_PRICE)} → 640`);
    const [before, after] = await Promise.all(
      [String(HOME_PRICE), '640'].map((price) => homeCell.getByText(price, { exact: true }).boundingBox()),
    );
    expect(before?.x).toBeGreaterThan(after?.x ?? Number.POSITIVE_INFINITY);
    await raiseElsewhere(page, optionId);

    await byTestId(page, CSV_APPLY_TEST_ID).click();

    await byTestId(page, CSV_RENEWED_TEST_ID).waitFor();
    await expect.poll(() => homeCell.innerText()).toBe(`${String(HOME_PRICE + RAISED_BY)} → 640`);
    await shoot(page, 'import-ar-desktop');
    await byTestId(page, CSV_APPLY_TEST_ID).click();
    await byTestId(page, CSV_IMPORT_DIALOG_TEST_ID).waitFor({ state: 'hidden' });
    await expect.poll(() => homePrice(page).inputValue()).toBe('640');
  });

  it('fits a phone in Arabic', async () => {
    await setDisplayLanguage(page, 'ar');
    await page.setViewportSize(PHONE);
    await openEditor();
    await raiseElsewhere(page, optionId);

    await byTestId(page, PRICING_SAVE_TEST_ID).click();

    await notice(page).waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(notice(page).evaluate((shown) => getComputedStyle(shown).textAlign)).resolves.toBe('start');
    await shoot(page, 'option-ar-phone');
  });
});
