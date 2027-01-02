import {
  type CustomerDetailView,
  DISPATCH_ROUTES,
  type OrderDetailFoundParcel,
  type OrderParcelView,
  type ParcelDoubtView,
} from '@cod/shared';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { placeOrder, storeAndVariant } from './dispatch-fixtures';
import { answerFor } from './packs-answers';

const ORIGIN = new URL(DASHBOARD_URL).origin;
const PARCEL_ID = '7001';
const OWN_ORDER = { id: '2001', orderNumber: '#00000009' };
const DOUBT: ParcelDoubtView = {
  parcelId: PARCEL_ID,
  state: 'notAdopted',
  agent: { id: '9001', name: 'Main', system: 'private-courier' },
  sentAt: '2026-12-22T10:00:00.000Z',
  foundNumber: 'T-FOUND',
  neverSentAt: '2026-12-23T10:00:00.000Z',
  isCarrierStillAsked: true,
  answers: ['carrierHasIt'],
  leadsTo: 'ownOrder',
  blockedBy: null,
  countedSince: [],
  needsTrackingNumber: false,
  needsCarrierParcelId: false,
};
const PARCEL: NonNullable<OrderParcelView['parcel']> = {
  ...{ id: PARCEL_ID, state: 'failed', reason: 'carrierNoAnswer', hasOwnOrder: false },
  ...{ agent: DOUBT.agent, trackingNumber: null },
  ...{ trackingStatus: null, openingAllowed: false, createdAt: DOUBT.sentAt, dispatchedAt: null },
  ...{ orderDisagrees: false, check: null, rerouted: null },
};
const CUSTOMER_ID = '7101';
const NO_ORDERS = { items: [], total: 0 };
const CUSTOMER: CustomerDetailView = {
  ...{ id: CUSTOMER_ID, name: 'Samia', phone: '0555 •• •• 11', phoneVisible: false },
  ...{ wilayaCode: null, communeOns: null, firstOrderAt: null, lastOrderAt: null },
  kpis: {
    orders: { count: 1, inProgress: 0 },
    delivered: { count: 0, of: 0, percent: null },
    returned: { count: 0, lastAt: null },
    spent: 3_000,
  },
  foundParcels: { amount: 3_000, count: 1, orders: [OWN_ORDER] },
  ...{ internalNote: '', mayBlock: false, mayEditNote: false, block: null, addresses: [] },
  ...{ inProgress: NO_ORDERS, orders: { ...NO_ORDERS, page: 1, limit: 20 } },
};
const isPageTooWide = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
const CASES = [
  {
    language: 'en',
    device: 'desktop',
    viewport: { width: 1280, height: 800 },
    words: {
      make: 'Make an order for it',
      open: /^Open order/,
      made: /now has its own order/,
      card: /It has its own order\./,
      cash: /^Includes .*3.?000.* from a found parcel$/u,
      order: /^Order/,
    },
  },
  {
    language: 'ar',
    device: 'phone',
    viewport: { width: 375, height: 812 },
    words: {
      make: 'إنشاء طلب له',
      open: /^فتح الطلب/,
      made: /أصبح للطرد طلب خاص به/,
      card: /وله طلب خاص به/,
      cash: /^منها .*3.?000.* من طرد تم العثور عليه$/u,
      order: /^الطلب/,
    },
  },
] as const;

describe('a found parcel its order cannot follow', () => {
  let browser: Browser;
  let orderId = '';

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    const store = await storeAndVariant(setup, `${ORIGIN}/admin-api`);
    const name = `Found ${Date.now().toString(36)}`;
    orderId = (await placeOrder(setup, ORIGIN, { ...store, name, confirm: true })).id;
    await setup.context().close();
  }, 180_000);

  afterAll(async () => {
    await browser.close();
  });

  const found = async (page: Page) => {
    const answers: unknown[] = [];
    const at = (route: string) => `**${route.replace(':id', orderId)}`;
    const doubts = () => (answers.length === 0 ? [DOUBT] : []);
    await page.route(at(DISPATCH_ROUTES.parcel), (route) => {
      const json: OrderParcelView = { doubts: doubts(), parcel: { ...PARCEL, hasOwnOrder: answers.length > 0 } };
      return route.fulfill({ json });
    });
    await page.route(at(DISPATCH_ROUTES.doubts), (route) => route.fulfill({ json: doubts() }));
    await page.route(at(DISPATCH_ROUTES.settleDoubt), (route) => {
      answers.push(route.request().postDataJSON());
      return route.fulfill({ json: { outcome: 'ownOrder', shortItems: [], ownOrder: OWN_ORDER } });
    });
    await answerFor(page, ['OrderOpsOrderDetail'], async (route) => {
      const answer = (await (await route.fetch()).json()) as { data: { codOrderDetail: object } };
      const foundParcel: OrderDetailFoundParcel = { firstOrder: null, madeOrders: [OWN_ORDER] };
      const linked = answers.length === 0 ? {} : { foundParcel };
      return { ...answer, data: { ...answer.data, codOrderDetail: { ...answer.data.codOrderDetail, ...linked } } };
    });
    return answers;
  };

  it.each(CASES)(
    'gets an order of its own in one click, and the page links to it ($language, $device)',
    async ({ language, device, viewport, words }) => {
      const page = await (await browser.newContext()).newPage();
      await loginAsDemoOwner(page, DASHBOARD_URL);
      const answers = await found(page);
      await setDisplayLanguage(page, language);
      await page.setViewportSize(viewport);
      await page.goto(`${DASHBOARD_URL}/cod-orders/${orderId}`, { waitUntil: 'domcontentloaded' });
      const notice = page.getByTestId('carriers-parcel-doubt').filter({ visible: true });

      await notice.getByRole('button', { name: words.make, exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: words.make, exact: true }).click();
      await page.getByText(words.made).first().waitFor();
      const link = page.getByTestId('order-found-parcel-card').getByRole('link', { name: words.open });
      await link.waitFor();
      await page.getByTestId('carriers-shipment').filter({ visible: true }).getByText(words.card).waitFor();

      expect(answers).toEqual([{ parcelId: PARCEL_ID, answer: 'carrierHasIt' }]);
      expect(await link.getAttribute('href')).toContain(`/cod-orders/${OWN_ORDER.id}`);
      expect(await isPageTooWide(page)).toBe(false);
      await page.screenshot({
        animations: 'disabled',
        path: `${SCREENSHOT_DIR}/found-order-linked-${language}-${device}.png`,
      });
      await setDisplayLanguage(page, 'en');
      await page.unrouteAll({ behavior: 'wait' });
      await page.context().close();
    },
  );

  it.each(CASES)(
    'is explained where its cash is counted: on the page of its buyer ($language, $device)',
    async ({ language, device, viewport, words }) => {
      const page = await (await browser.newContext()).newPage();
      await loginAsDemoOwner(page, DASHBOARD_URL);
      await page.route(
        ({ pathname }) => pathname === `/customers/${CUSTOMER_ID}`,
        (route) => route.fulfill({ json: CUSTOMER }),
      );
      await setDisplayLanguage(page, language);
      await page.setViewportSize(viewport);
      await page.goto(`${DASHBOARD_URL}/cod-orders/customers/${CUSTOMER_ID}`, { waitUntil: 'domcontentloaded' });

      const cash = page.getByText(words.cash);
      await cash.waitFor();

      const link = cash.locator('..').getByRole('link', { name: words.order });
      expect(await link.getAttribute('href')).toContain(`/cod-orders/${OWN_ORDER.id}`);
      expect(await isPageTooWide(page)).toBe(false);
      await page.screenshot({
        animations: 'disabled',
        path: `${SCREENSHOT_DIR}/found-order-customer-${language}-${device}.png`,
      });
      await setDisplayLanguage(page, 'en');
      await page.unrouteAll({ behavior: 'wait' });
      await page.context().close();
    },
  );
});
