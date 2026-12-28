import { type ReturnableOrderView, RETURN_ROUTES } from '@cod/shared';
import { type Browser, chromium, type Locator, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { carriersApi, removeAccountsNamed } from '../carriers-fixtures';
import { DASHBOARD_URL, SCREENSHOT_DIR } from '../dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from '../dashboard-session';
import type { PlacedOrder } from '../dispatch-fixtures';
import { openAfterDelivery, parcelEnds } from '../returns-fixtures';
import { returnByHand, shippedIds, superadminOnStoreOf } from './by-hand';
import { connectExchangeAccount, type Delivered, type DemoItem, deliveredOrders } from './exchange-fixtures';
import { at, DESKTOP, fill, formUrl, orderUrl, placeTwice, shoot } from './walk-screens';

const runId = `${Date.now().toString(36)}r`;
const ACCOUNT = `Exchanger ${runId}`;
const OTHER_ACCOUNT = `Another ${runId}`;
const ORIGIN = new URL(DASHBOARD_URL).origin;
const TIMEOUT = 240_000;
const WORKER_WAIT = { timeout: 60_000, interval: 2_000 };
/** Each message in either language: a picture is taken only once it says this. */
const REFUSED = /first order's carrier account|بحساب التوصيل الذي سلّم الطلب الأول/;
const CONFLICT = /return of the first order no longer fit|لم يعد (هذا )?الاستبدال ومرتجع الطلب الأول/;

/** Places an exchange of `units` of `back` from the exchange form, and confirms it. */
async function confirmedExchange(page: Page, original: PlacedOrder, back: DemoItem, units: number) {
  await page.goto(formUrl(original), { waitUntil: 'domcontentloaded' });
  await fill(page, back, units);
  const { order } = await placeTwice(page);
  await carriersApi(page, `${ORIGIN}/orders/confirm/${order.id}`, 'POST', {});
  return order;
}

/** Asks, from the order page, for the other account to carry the order; resolves to the refusal on screen. */
const refusedDispatch = (page: Page, order: PlacedOrder) => async (): Promise<Locator> => {
  await page.goto(orderUrl(order), { waitUntil: 'domcontentloaded' });
  await page.getByTestId('order-ops-detail-dispatch').click();
  const dialog = page.getByTestId('carriers-dispatch');
  await dialog.getByRole('combobox').click();
  await page.getByRole('option', { name: OTHER_ACCOUNT }).click();
  await dialog.getByRole('button', { name: /^(Dispatch|إرسال)$/ }).click();
  const message = dialog.getByText(REFUSED);
  await message.waitFor();
  return message;
};

const warned = (page: Page, order: PlacedOrder) => async (): Promise<Locator> => {
  const warning = await at(page, orderUrl(order), 'order-exchange-conflict')();
  expect(await warning.innerText()).toMatch(CONFLICT);
  return warning;
};

describe('what staff see when an exchange goes wrong', () => {
  let browser: Browser;
  let page: Page;
  let shop: Delivered;

  afterEach(async ({ task }) => {
    if (task.result?.state === 'fail')
      await page.screenshot({ path: `${SCREENSHOT_DIR}/exchange-walk-failed-${task.id}.png` });
  });

  beforeAll(async () => {
    browser = await chromium.launch();
    page = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
    shop = await deliveredOrders(page, ACCOUNT);
    await connectExchangeAccount(page, OTHER_ACCOUNT);
  }, 300_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    await setDisplayLanguage(cleanup, 'en');
    await removeAccountsNamed(cleanup, runId);
    await browser.close();
  });

  it(
    "refuses to dispatch with another account than the first order's, and says what to do",
    async () => {
      const exchange = await confirmedExchange(page, shop.second, shop.tee, 1);

      await shoot(page, 'dispatch-refused', refusedDispatch(page, exchange));
    },
    TIMEOUT,
  );

  it(
    'warns on both orders when a delivered exchange cannot reopen its return',
    async () => {
      // Staff move the travelling exchange to Returned, then take the same goods back in another return.
      const exchange = await confirmedExchange(page, shop.first, shop.tee, 2);
      const admin = await superadminOnStoreOf(browser, page);
      const before = await shippedIds(admin);
      const ids = [exchange.id];
      await carriersApi(page, `${ORIGIN}/orders/dispatch`, 'POST', { ids, agentId: shop.agentId });
      await returnByHand(admin, before);
      await admin.context().close();
      const returnable = `${ORIGIN}${RETURN_ROUTES.returnable.replace(':id', shop.first.id)}`;
      await vi.waitFor(async () => {
        expect((await carriersApi<ReturnableOrderView>(page, returnable)).status).toBe('ok');
      }, WORKER_WAIT);
      await openAfterDelivery(page, shop.first);

      // The carrier delivers it after all.
      await parcelEnds(page, exchange, 'deliver');

      await vi.waitFor(async () => {
        await page.goto(orderUrl(shop.first), { waitUntil: 'domcontentloaded' });
        await page.getByTestId('order-exchange-conflict').waitFor({ timeout: 5_000 });
      }, WORKER_WAIT);
      await shoot(page, 'conflict-original', warned(page, shop.first));
      await shoot(page, 'conflict-exchange', warned(page, exchange));
    },
    TIMEOUT,
  );
});
