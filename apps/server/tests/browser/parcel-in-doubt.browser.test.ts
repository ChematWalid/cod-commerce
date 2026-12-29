import type { OrderParcelView, ParcelDoubtView } from '@cod/shared';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { placeOrder, type PlacedOrder, storeAndVariant } from './dispatch-fixtures';
import { answerFor } from './packs-answers';

const runId = Date.now().toString(36);
const ORIGIN = new URL(DASHBOARD_URL).origin;
const PARCEL_ID = '7001';
const SENT_AT = '2026-12-22T10:00:00.000Z';
const AGENT = { id: '9001', name: 'Main', system: 'private-courier' };

const DOUBT: ParcelDoubtView = {
  parcelId: PARCEL_ID,
  state: 'inDoubt',
  agent: AGENT,
  sentAt: SENT_AT,
  foundNumber: null,
  neverSentAt: null,
  isCarrierStillAsked: true,
  answers: ['neverSent', 'carrierHasIt'],
  needsTrackingNumber: true,
  needsCarrierParcelId: false,
};
const PARCEL: OrderParcelView = {
  doubts: [DOUBT],
  parcel: {
    ...{ id: PARCEL_ID, state: 'failed', reason: 'carrierNoAnswer', agent: AGENT },
    ...{ trackingNumber: null, trackingStatus: null, openingAllowed: false, createdAt: SENT_AT, dispatchedAt: null },
    ...{ orderDisagrees: false, check: null, rerouted: null },
  },
};

const CASES = [
  {
    language: 'en',
    device: 'desktop',
    viewport: { width: 1280, height: 800 },
    words: {
      ...{ edit: 'Edit order', contact: 'Edit contact and note', question: 'Was the parcel sent?' },
      ...{ yes: 'Yes, the carrier has it', no: 'No, it was never sent', saved: 'saved as never sent' },
      cancel: 'Cancel order',
    },
  },
  {
    language: 'ar',
    device: 'phone',
    viewport: { width: 375, height: 812 },
    words: {
      ...{ edit: 'تعديل الطلب', contact: 'تعديل بيانات الاتصال والملاحظة', question: 'هل أُرسل الطرد؟' },
      ...{ yes: 'نعم، هو لدى شركة التوصيل', no: 'لا، لم يُرسل قط', saved: 'لم يُرسل قط' },
      cancel: 'إلغاء الطلب',
    },
  },
] as const;

const overflowsSideways = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

describe('an order whose parcel is in doubt', () => {
  let browser: Browser;
  let page: Page;
  const orders: Partial<Record<'en' | 'ar', PlacedOrder>> = {};

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    const store = await storeAndVariant(setup, `${ORIGIN}/admin-api`);
    for (const { language } of CASES) {
      const name = `Doubted ${language} ${runId}`;
      orders[language] = await placeOrder(setup, ORIGIN, { ...store, name, confirm: true });
    }
    await setup.context().close();
  }, 180_000);

  afterAll(async () => {
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
  });

  afterEach(async () => {
    await page.unrouteAll({ behavior: 'wait' });
    await page.context().close();
  });

  const inDoubt = async (orderId: string): Promise<void> => {
    await page.route(`**/orders/${orderId}/parcel`, (route) => route.fulfill({ json: PARCEL }));
    await page.route(`**/orders/${orderId}/parcel-doubts`, (route) => route.fulfill({ json: [DOUBT] }));
    await answerFor(page, ['OrderOpsOrderDetail'], async (route) => {
      const answer = (await (await route.fetch()).json()) as { data: { codOrderDetail: { allowedActions: string[] } } };
      const { codOrderDetail } = answer.data;
      const allowedActions = codOrderDetail.allowedActions.filter((action) => action !== 'edit_items');
      const held = { ...codOrderDetail, allowedActions, editReach: 'contact', awaitsParcelAnswer: true };
      return { ...answer, data: { ...answer.data, codOrderDetail: held } };
    });
  };

  it.each(CASES)(
    'asks whether it was sent before a cancel, and sends the answer with it ($language, $device)',
    async ({ language, device, viewport, words }) => {
      const orderId = orders[language]?.id ?? '';
      const sent: unknown[] = [];
      await inDoubt(orderId);
      await answerFor(page, ['OrderOpsCancel'], (route) => {
        sent.push((route.request().postDataJSON() as { variables: unknown }).variables);
        return { data: { cancelCodOrder: { id: orderId, status: 'canceled' } } };
      });
      await setDisplayLanguage(page, language);
      await page.setViewportSize(viewport);
      const shoot = (name: string) =>
        page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/doubt-${name}-${language}-${device}.png` });

      await page.goto(`${DASHBOARD_URL}/cod-orders/${orderId}`, { waitUntil: 'domcontentloaded' });
      const notice = page.getByTestId('carriers-parcel-doubt').filter({ visible: true });
      await notice.waitFor();
      await page.getByRole('link', { name: words.contact, exact: true }).waitFor();
      const editLinks = await page.getByRole('link', { name: words.edit, exact: true }).count();
      await shoot('notice');
      await page.getByTestId('order-detail-more-actions').click();
      await page.getByRole('menuitem', { name: words.cancel, exact: true }).click();
      const question = page.getByRole('dialog', { name: words.question, exact: true });
      await question.getByRole('button', { name: words.yes, exact: true }).waitFor();
      const isTooWide = await overflowsSideways(page);
      await shoot('cancel-question');
      await question.getByRole('button', { name: words.no, exact: true }).click();
      const form = page.getByTestId('order-detail-cancel-dialog');
      await form.getByText(words.saved).waitFor();
      await shoot('cancel-form');
      await form.getByTestId('order-ops-dialog-save').click();
      await form.waitFor({ state: 'detached' });

      expect([editLinks, isTooWide]).toEqual([0, false]);
      expect(sent).toEqual([
        { id: orderId, input: expect.objectContaining({ neverSentParcelIds: [PARCEL_ID] }) as unknown },
      ]);
      await setDisplayLanguage(page, 'en');
    },
  );
});
