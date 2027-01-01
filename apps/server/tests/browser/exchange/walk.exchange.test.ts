import { type Browser, chromium, type Locator, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { removeAccountsNamed } from '../carriers-fixtures';
import { DASHBOARD_URL, SCREENSHOT_DIR } from '../dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from '../dashboard-session';
import type { PlacedOrder } from '../dispatch-fixtures';
import { returnIdOf } from '../returns-fixtures';
import { type Delivered, deliveredOrders } from './exchange-fixtures';
import { at, DESKTOP, fill, openForm, orderUrl, placeTwice, shoot } from './walk-screens';

const runId = Date.now().toString(36);
const ACCOUNT = `Exchanger ${runId}`;
const WALK_TIMEOUT = 240_000;
/** A dispatch and a delivery are both finished by the worker. */
const WORKER_WAIT = { timeout: 60_000, interval: 2_000 };

const CREDIT = 'Credit for returned goods';
const COLLECT = 'To collect';
const COLLECTED = 'Collected';
const OWED_PENDING = 'To give back once it is delivered';
const OWED_DUE = 'To give back to the buyer';

/** The exchange money on screen, by label, in whole dinars. */
const moneyOf = async (page: Page): Promise<Record<string, number>> =>
  Object.fromEntries(
    await page
      .getByTestId('order-exchange-money')
      .locator('dl > div')
      .evaluateAll((rows) =>
        rows.map((row) => [
          row.querySelector('dt')?.textContent ?? '',
          Number((row.querySelector('dd')?.textContent ?? '').replace(/\D/g, '')),
        ]),
      ),
  );

describe('a whole exchange', () => {
  let browser: Browser;
  let page: Page;
  let shop: Delivered;
  let exchange: PlacedOrder;
  let costlier: PlacedOrder;
  /** Two tees come back (the credit), a bottle goes out: the bottle and its delivery cost less. */
  const credit = () => 2 * shop.tee.price;
  const owed = () => credit() - shop.bottle.price - shop.bottleShipping;
  /** One tee comes back, the dress goes out: the rest is collected. */
  const collect = () => shop.dress.price + shop.dressShipping - shop.tee.price;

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
    expect(owed()).toBeGreaterThan(0);
    expect(collect()).toBeGreaterThan(0);
  }, 300_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    await setDisplayLanguage(cleanup, 'en');
    await removeAccountsNamed(cleanup, runId);
    await browser.close();
  });

  it(
    'exchanges from the order page, saying why the button waits, and places one order on a double press',
    async () => {
      await page.goto(orderUrl(shop.first), { waitUntil: 'domcontentloaded' });
      await page.getByTestId('order-detail-more-actions').click();
      const item = page.getByRole('menuitem', { name: 'Exchange order' });
      expect(await item.getAttribute('aria-disabled')).not.toBe('true');
      await item.click();
      await page.getByRole('button', { name: 'Yes, everything was paid' }).click();
      await page.getByTestId('order-form-exchange-returned').waitFor();
      expect(await page.getByTestId('order-form-submit').isDisabled()).toBe(true);
      expect(await page.getByTestId('order-form-submit-reason').innerText()).toContain('Choose what comes back.');

      const empty = () => openForm(page, shop.first);
      await shoot(page, 'form-empty', empty);
      await shoot(page, 'form-filled', async () => {
        await empty();
        await fill(page, shop.tee, 2);
        const money = page.getByTestId('order-exchange-money');
        await money.waitFor();
        return money;
      });
      await empty();
      await fill(page, shop.tee, 2);
      await page.locator('dt', { hasText: 'Order value' }).waitFor();
      await expect.poll(() => moneyOf(page)).toEqual({ [CREDIT]: credit(), [COLLECT]: 0, [OWED_PENDING]: owed() });

      const placed = await placeTwice(page);
      exchange = placed.order;
      expect(placed.requests).toBe(1);
    },
    WALK_TIMEOUT,
  );

  it(
    'links the two orders, words the money as pending and collects what the credit does not cover',
    async () => {
      await page.goto(orderUrl(exchange), { waitUntil: 'domcontentloaded' });
      await expect.poll(() => moneyOf(page)).toEqual({ [CREDIT]: credit(), [COLLECT]: 0, [OWED_PENDING]: owed() });
      await page.getByRole('link', { name: 'Open the first order' }).click();
      await page.waitForURL(new RegExp(`/cod-orders/${shop.first.id}$`));
      await page.getByRole('link', { name: 'Open the exchange' }).click();
      await page.waitForURL(new RegExp(`/cod-orders/${exchange.id}$`));
      await shoot(page, 'exchange-order', at(page, orderUrl(exchange), 'order-exchange-card'));
      await shoot(page, 'first-order', at(page, orderUrl(shop.first), 'order-exchange-card'));

      await openForm(page, shop.second);
      await fill(page, shop.tee, 1);
      await expect.poll(() => moneyOf(page)).toEqual({ [CREDIT]: shop.tee.price, [COLLECT]: collect() });
      costlier = (await placeTwice(page)).order;
    },
    WALK_TIMEOUT,
  );

  it(
    'shows "To collect" in the orders list for exchanges only',
    async () => {
      const list = `${DASHBOARD_URL}/cod-orders?tab=all`;
      const rowOf = ({ orderNumber }: PlacedOrder): Locator =>
        page
          .getByTestId('order-ops-order-row')
          .filter({ has: page.getByText(orderNumber, { exact: true }) })
          .filter({ visible: true });
      const collectIn = async (order: PlacedOrder): Promise<number> => {
        const line = /To collect\s*([^\n\t]*)/.exec(await rowOf(order).innerText())?.[1];
        return line === undefined ? Number.NaN : Number(line.replace(/\D/g, ''));
      };
      await page.goto(list, { waitUntil: 'domcontentloaded' });
      await expect.poll(() => collectIn(exchange)).toBe(0);
      await expect.poll(() => collectIn(costlier)).toBe(collect());
      expect(await rowOf(shop.first).innerText()).not.toContain(COLLECT);
      await shoot(page, 'list', async () => {
        await page.goto(list, { waitUntil: 'domcontentloaded' });
        const rows = page.getByTestId('order-ops-order-row');
        await rows.filter({ visible: true }).first().waitFor();
        return rows;
      });
    },
    WALK_TIMEOUT,
  );

  it(
    'dispatches and delivers it by hand, then the money is due and "Process the return" opens its return',
    async () => {
      await page.goto(orderUrl(exchange), { waitUntil: 'domcontentloaded' });
      await page.getByTestId('order-detail-confirm').click();
      await page.getByTestId('order-ops-detail-dispatch').click();
      const dispatch = page.getByRole('dialog');
      await expect.poll(() => dispatch.getByRole('combobox').innerText()).toContain(ACCOUNT);
      await dispatch.getByRole('button', { name: 'Dispatch', exact: true }).click();
      await page.getByText('Successfully dispatched 1 out of 1 order(s)').first().waitFor();

      await page.goto(`${DASHBOARD_URL}/tracking`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('searchbox', { name: 'Search number, name, phone' }).fill(exchange.orderNumber);
      const rows = page.getByTestId('tracking-row').filter({ visible: true });
      await expect.poll(() => rows.count(), WORKER_WAIT).toBe(1);
      await rows.getByRole('button', { name: /^Open parcel/ }).click();
      await page.getByTestId('tracking-drawer').getByRole('button', { name: 'Mark delivered' }).click();
      const delivered = page.waitForResponse((response) => response.url().includes('/orders/deliver/'));
      await page.getByRole('button', { name: 'Mark delivered' }).last().click();
      expect((await delivered).ok()).toBe(true);

      const process = page.getByRole('link', { name: 'Process the return' });
      await vi.waitFor(async () => {
        await page.goto(orderUrl(exchange), { waitUntil: 'domcontentloaded' });
        await process.waitFor({ timeout: 5_000 });
      }, WORKER_WAIT);
      await expect.poll(() => moneyOf(page)).toEqual({ [CREDIT]: credit(), [COLLECTED]: 0, [OWED_DUE]: owed() });
      await shoot(page, 'due', at(page, orderUrl(exchange), 'order-exchange-money'));

      const returnId = await returnIdOf(page, exchange);
      await page.goto(orderUrl(exchange), { waitUntil: 'domcontentloaded' });
      await process.click();
      await expect.poll(() => new URL(page.url()).searchParams.get('returnId')).toContain(returnId);
      await expect.poll(() => page.getByTestId('returns-dialog').innerText()).toContain(shop.tee.title);
      await shoot(
        page,
        'returns-dialog',
        at(page, `${DASHBOARD_URL}/tracking/returns?returnId=${returnId}`, 'returns-dialog'),
      );
    },
    WALK_TIMEOUT,
  );
});
