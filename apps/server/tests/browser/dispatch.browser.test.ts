import { CARRIER_ROUTES, type CarrierAccountDetails } from '@cod/shared';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { carriersApi, connectCourier, removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { type PlacedOrder, placeOrder, storeAndVariant } from './dispatch-fixtures';
import { addActiveMember, uniqueEmail } from './team-fixtures';

const runId = Date.now().toString(36);
const ORIGIN = new URL(DASHBOARD_URL).origin;
const ADMIN_API = `${ORIGIN}/admin-api`;
const ACCOUNT = `Courier ${runId}`;
/** Ticks the order's row on the orders list. */
const tick = (page: Page, { orderNumber }: PlacedOrder) =>
  page.getByRole('checkbox', { name: `Select order ${orderNumber}` }).click();

/** Picks the account in the agent select of `order`'s row. */
async function chooseAgent(page: Page, { orderNumber }: PlacedOrder): Promise<void> {
  await page
    .getByRole('dialog')
    .getByRole('combobox', { name: new RegExp(orderNumber) })
    .click();
  await page.getByRole('option', { name: ACCOUNT }).click();
}

describe('dispatch', () => {
  let browser: Browser;
  let page: Page;
  let agentId: string;
  let own: PlacedOrder;
  let other: PlacedOrder;
  let pending: PlacedOrder;
  let single: PlacedOrder;

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    await setDisplayLanguage(setup, 'en');
    await addActiveMember(browser, setup, uniqueEmail('dispatch'));
    await setup.goto(`${DASHBOARD_URL}/delivery`, { waitUntil: 'domcontentloaded' });
    await connectCourier(setup, ACCOUNT);
    const accounts = await carriersApi<CarrierAccountDetails[]>(setup, `${ORIGIN}${CARRIER_ROUTES.accounts}`);
    agentId = accounts.find(({ name }) => name === ACCOUNT)?.id ?? '';
    const store = await storeAndVariant(setup, ADMIN_API);
    const place = (name: string, confirm: boolean) => placeOrder(setup, ORIGIN, { ...store, name, confirm });
    own = await place(`Amina ${runId}`, true);
    other = await place(`Karim ${runId}`, true);
    pending = await place(`Lila ${runId}`, false);
    single = await place(`Omar ${runId}`, true);
    await carriersApi(setup, `${ORIGIN}/orders/${own.id}/carrier`, 'PATCH', { agentId });
    await setup.context().close();
  }, 180_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    await removeAccountsNamed(cleanup, runId);
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
  });

  afterEach(async () => {
    await page.context().close();
  });

  it('dispatches the valid orders of a mixed selection and says why the rest did not go', async () => {
    await page.goto(`${DASHBOARD_URL}/cod-orders?tab=all`, { waitUntil: 'domcontentloaded' });
    for (const order of [own, other, pending]) await tick(page, order);
    await page.getByRole('button', { name: 'Dispatch', exact: true }).click();
    const dialog = page.getByRole('dialog');
    const ownSelect = dialog.getByRole('combobox', { name: new RegExp(own.orderNumber) });
    await expect.poll(() => ownSelect.innerText()).toContain(ACCOUNT);
    await chooseAgent(page, other);
    await chooseAgent(page, pending);

    await dialog.getByRole('button', { name: 'Dispatch', exact: true }).click();

    await page.getByText('Successfully dispatched 2 out of 3 order(s)').first().waitFor();
    await expect.poll(() => dialog.getByRole('status').innerText()).toContain('Dispatched 2 of 3');
    await expect.poll(() => dialog.innerText()).toContain('The order is not confirmed.');
    await dialog.getByRole('button', { name: 'Close' }).first().click();
    await dialog.waitFor({ state: 'hidden' });
  });

  it('dispatches one order from its page and shows its shipment', async () => {
    await page.goto(`${DASHBOARD_URL}/cod-orders/${single.id}`, { waitUntil: 'domcontentloaded' });
    const card = page.getByTestId('carriers-shipment');
    await card.getByRole('combobox', { name: 'Carrier for this order' }).click();
    await page.getByRole('option', { name: ACCOUNT }).click();
    await page.getByText('Delivery agent saved').first().waitFor();
    await page.getByTestId('order-ops-detail-dispatch').click();
    const dialog = page.getByRole('dialog');
    await expect.poll(() => dialog.getByRole('combobox').innerText()).toContain(ACCOUNT);
    await dialog.getByRole('button', { name: 'Dispatch', exact: true }).click();
    await page.getByText('Successfully dispatched 1 out of 1 order(s)').first().waitFor();
    await dialog.getByRole('button', { name: 'Close' }).first().click();

    // The Dispatch button goes with the dispatch: focus lands on the page, not nowhere.
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('MAIN');
    await expect.poll(() => card.innerText()).toContain('Tracking number');
    await expect.poll(() => card.innerText()).toContain(single.orderNumber);
    await setDisplayLanguage(page, 'ar');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect.poll(() => card.innerText()).toContain('رقم التتبع');
    await setDisplayLanguage(page, 'en');
  });

  it('keeps the selected order cards inside a phone screen and the buyer address in its own direction', async () => {
    await page.setViewportSize({ width: 375, height: 812 });
    for (const language of ['en', 'ar'] as const) {
      await setDisplayLanguage(page, language);
      await page.goto(`${DASHBOARD_URL}/cod-orders?tab=all`, { waitUntil: 'domcontentloaded' });
      const cards = page.getByTestId('order-ops-orders-cards');
      await cards.getByRole('checkbox').first().click();

      const edges = await cards
        .locator('li')
        .evaluateAll((items) =>
          items.map((item) => item.getBoundingClientRect()).map(({ left, right }) => [left, right] as const),
        );

      expect(edges.filter(([left, right]) => left < 0 || right > 375)).toEqual([]);
    }
    await page.goto(`${DASHBOARD_URL}/cod-orders/${single.id}`, { waitUntil: 'domcontentloaded' });
    const address = page.getByText('1 Rue Didouche', { exact: true });
    await address.waitFor();
    // Where the glyphs landed: the leading number stays left of the street's name on the Arabic page.
    const numberLeads = await address.evaluate((node) => {
      const text = node.firstChild;
      if (text === null) return false;
      const leftOf = (at: number): number => {
        const range = document.createRange();
        range.setStart(text, at);
        range.setEnd(text, at + 1);
        return range.getBoundingClientRect().left;
      };
      return leftOf(0) < leftOf(2);
    });

    expect(numberLeads).toBe(true);
    await setDisplayLanguage(page, 'en');
  });
});
