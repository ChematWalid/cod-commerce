import type { AcceptanceQuote, RecordAcceptanceBody } from '@cod/shared';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ACCEPTANCE_SCREENS,
  ACCEPTANCE_TEXTS,
  acceptanceCard,
  acceptanceDialog,
  openOrder,
  shootAcceptance,
  showIn,
} from '../acceptance-fixtures';
import { carriersApi, removeAccountsNamed } from '../carriers-fixtures';
import { DASHBOARD_URL } from '../dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from '../dashboard-session';
import type { PlacedOrder } from '../dispatch-fixtures';
import { parcelEnds } from '../returns-fixtures';
import { type Delivered, deliveredOrders } from './exchange-fixtures';
import { DESKTOP, fill, formUrl, openForm, placeTwice } from './walk-screens';

const runId = `${Date.now().toString(36)}k`;
const ORIGIN = new URL(DASHBOARD_URL).origin;
const TIMEOUT = 240_000;
const EN = ACCEPTANCE_TEXTS.en;
const AMOUNTS = /^(Collected|To give back|المُحصَّل|يُرَدّ إلى الزبون)$/;

describe('what a buyer kept, around an exchange', () => {
  let browser: Browser;
  let page: Page;
  let shop: Delivered;
  let exchange: PlacedOrder;

  beforeAll(async () => {
    browser = await chromium.launch();
    page = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
    shop = await deliveredOrders(page, `Exchanger ${runId}`);
    await openForm(page, shop.second);
    await fill(page, shop.dress, 1);
    await page.getByTestId('order-form-lines-list').getByRole('button', { name: 'One more' }).first().click();
    exchange = (await placeTwice(page)).order;
    await carriersApi(page, `${ORIGIN}/orders/confirm/${exchange.id}`, 'POST', {});
    await carriersApi(page, `${ORIGIN}/orders/dispatch`, 'POST', { ids: [exchange.id], agentId: shop.agentId });
    await parcelEnds(page, exchange, 'deliver');
  }, 300_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    await setDisplayLanguage(cleanup, 'en');
    await removeAccountsNamed(cleanup, runId);
    await browser.close();
  });

  it(
    'opens the question from "No" on the exchange form, in each language and size',
    async () => {
      for (const screen of ACCEPTANCE_SCREENS) {
        const texts = ACCEPTANCE_TEXTS[screen.language];
        await page.goto(`${DASHBOARD_URL}/cod-orders`, { waitUntil: 'domcontentloaded' });
        await showIn(page, screen);
        await page.goto(formUrl(shop.first), { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: texts.yes, exact: true }).waitFor();
        await shootAcceptance(page, 'exchange-asks', screen);
        await page.getByRole('button', { name: texts.no, exact: true }).click();

        await page.waitForURL(new RegExp(`/cod-orders/${shop.first.id}\\?ask=kept$`));
        await acceptanceDialog(page).getByRole('group', { name: texts.kept, exact: true }).waitFor();
      }
    },
    TIMEOUT,
  );

  it(
    "shows the server's two amounts on an exchange, and sends no cash",
    async () => {
      const dialog = acceptanceDialog(page);
      for (const screen of ACCEPTANCE_SCREENS) {
        const texts = ACCEPTANCE_TEXTS[screen.language];
        await page.goto(`${DASHBOARD_URL}/cod-orders`, { waitUntil: 'domcontentloaded' });
        await showIn(page, screen);
        await page.goto(`${DASHBOARD_URL}/cod-orders/${exchange.id}?ask=kept`, { waitUntil: 'domcontentloaded' });
        const answered = page.waitForResponse((response) => response.url().endsWith('/acceptance-quote'));
        await dialog.getByRole('button', { name: texts.less, exact: true, disabled: false }).first().click();
        const { collect, owed } = (await (await answered).json()) as AcceptanceQuote;
        const amounts = dialog.locator('dl > div').filter({ has: page.locator('dt', { hasText: AMOUNTS }) });
        await expect
          .poll(async () => (await amounts.locator('dd').allInnerTexts()).map((text) => text.replace(/\D/g, '')))
          .toEqual([String(collect), String(owed)]);
        expect(await dialog.getByLabel(texts.cash).count()).toBe(0);
        await shootAcceptance(page, 'exchange-amounts', screen);
      }
      await page.goto(`${DASHBOARD_URL}/cod-orders`, { waitUntil: 'domcontentloaded' });
      await showIn(page, { language: 'en', device: 'desktop' });
      await page.goto(`${DASHBOARD_URL}/cod-orders/${exchange.id}?ask=kept`, { waitUntil: 'domcontentloaded' });
      await dialog.getByRole('button', { name: EN.less, exact: true }).first().click();
      const save = dialog.getByRole('button', { name: EN.save, exact: true });
      await expect.poll(() => save.isEnabled()).toBe(true);
      const sent = page.waitForRequest((request) => request.method() === 'PUT');
      await save.click();

      expect((await sent).postDataJSON() as RecordAcceptanceBody).not.toHaveProperty('cash');
      await dialog.waitFor({ state: 'detached' });
      await openOrder(page, exchange.id);
      await acceptanceCard(page).waitFor();
    },
    TIMEOUT,
  );
});
