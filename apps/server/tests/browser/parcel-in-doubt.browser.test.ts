import { DISPATCH_ROUTES, type OrderParcelView, type ParcelDoubtView, TRACKING_ROUTES } from '@cod/shared';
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
  leadsTo: 'thisOrder',
  blockedBy: null,
  countedSince: [],
  needsTrackingNumber: true,
  needsCarrierParcelId: false,
};
const FAILED: NonNullable<OrderParcelView['parcel']> = {
  ...{ id: PARCEL_ID, state: 'failed', reason: 'carrierNoAnswer', agent: AGENT },
  ...{ trackingNumber: null, trackingStatus: null, openingAllowed: false, createdAt: SENT_AT, dispatchedAt: null },
  ...{ orderDisagrees: false, hasOwnOrder: false, check: null, rerouted: null },
};
const PARCEL: OrderParcelView = { doubts: [DOUBT], parcel: FAILED };

const NEVER_SENT: OrderParcelView = { ...PARCEL, doubts: [] };
const SHIPPED: OrderParcelView = {
  doubts: [],
  parcel: { ...FAILED, state: 'dispatched', reason: null, trackingNumber: 'T-1', trackingStatus: 'to-desk' },
};

type Standing = 'awaited' | 'neverSent' | 'shipped';
const PARCELS: Readonly<Record<Standing, OrderParcelView>> = {
  awaited: PARCEL,
  neverSent: NEVER_SENT,
  shipped: SHIPPED,
};
const DETAILS: Readonly<Record<Standing, object>> = {
  awaited: { status: 'confirmed', editReach: 'contact', awaitsParcelAnswer: true },
  neverSent: { status: 'canceled', editReach: 'note-only', awaitsParcelAnswer: false, allowedActions: [] },
  shipped: { status: 'dispatched', editReach: 'contact', awaitsParcelAnswer: false, allowedActions: [] },
};

const CASES = [
  {
    language: 'en',
    device: 'desktop',
    viewport: { width: 1280, height: 800 },
    words: {
      ...{ edit: 'Edit order', contact: 'Edit contact and note', question: 'Was the parcel sent?' },
      ...{ yes: 'Yes, the carrier has it', no: 'No, it was never sent', saved: 'saved as never sent' },
      ...{ cancel: 'Cancel order', number: 'Tracking number', hasIt: 'The carrier has it' },
      ...{ shipped: 'The order is shipped, not cancelled', takeBack: 'The shipment can still be cancelled' },
    },
  },
  {
    language: 'ar',
    device: 'phone',
    viewport: { width: 375, height: 812 },
    words: {
      ...{ edit: 'تعديل الطلب', contact: 'تعديل بيانات الاتصال والملاحظة', question: 'هل أُرسل الطرد؟' },
      ...{ yes: 'نعم، هو لدى شركة التوصيل', no: 'لا، لم يُرسل قط', saved: 'لم يُرسل قط' },
      ...{ cancel: 'إلغاء الطلب', number: 'رقم التتبع', hasIt: 'الطرد لدى شركة التوصيل' },
      ...{ shipped: 'أصبح الطلب مشحونًا ولم يُلغَ', takeBack: 'ما زال إلغاء الشحن ممكنًا' },
    },
  },
] as const;

interface OrderAnswer {
  readonly data: { readonly codOrderDetail: object } | null;
  readonly errors?: readonly { readonly message: string; readonly extensions?: { readonly code?: string } }[];
}
interface RefusedRead {
  readonly errors: OrderAnswer['errors'];
  readonly namesStore: boolean;
}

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

  const inDoubt = async (orderId: string) => {
    const world = {
      standing: 'awaited' as Standing,
      detailReads: 0,
      cancels: [] as unknown[],
      answers: [] as unknown[],
      refusedReads: [] as RefusedRead[],
    };
    const at = (route: string) => `**${route.replace(':id', orderId)}`;
    await page.route(at(DISPATCH_ROUTES.parcel), (route) => route.fulfill({ json: PARCELS[world.standing] }));
    await page.route(at(DISPATCH_ROUTES.doubts), (route) => route.fulfill({ json: PARCELS[world.standing].doubts }));
    await page.route(at(TRACKING_ROUTES.parcel), (route) => route.fulfill({ json: { canUndispatch: true } }));
    await page.route(at(DISPATCH_ROUTES.settleDoubt), (route) => {
      world.answers.push(route.request().postDataJSON());
      world.standing = 'shipped';
      return route.fulfill({ json: { outcome: 'shipped', shortItems: [], ownOrder: null } });
    });
    await answerFor(page, ['mutation OrderOpsCancel('], (route) => {
      world.cancels.push((route.request().postDataJSON() as { variables: unknown }).variables);
      world.standing = 'neverSent';
      return { data: { cancelCodOrder: { id: orderId, status: 'canceled' } } };
    });
    await answerFor(page, ['OrderOpsOrderDetail'], async (route) => {
      const answer = (await (await route.fetch()).json()) as OrderAnswer;
      if (answer.data === null) {
        const namesStore = route.request().headers()['vendure-token'] !== undefined;
        world.refusedReads.push({ errors: answer.errors, namesStore });
        return answer;
      }
      const codOrderDetail = { ...answer.data.codOrderDetail, ...DETAILS[world.standing] };
      world.detailReads += 1;
      return { ...answer, data: { ...answer.data, codOrderDetail } };
    });
    return world;
  };

  const asked = async ({ language, viewport, words }: (typeof CASES)[number]) => {
    const orderId = orders[language]?.id ?? '';
    const world = await inDoubt(orderId);
    await setDisplayLanguage(page, language);
    await page.setViewportSize(viewport);
    await page.goto(`${DASHBOARD_URL}/cod-orders/${orderId}`, { waitUntil: 'domcontentloaded' });
    const notice = page.getByTestId('carriers-parcel-doubt').filter({ visible: true });
    const isShown = await notice.waitFor().then(
      () => true,
      () => false,
    );
    expect({ isShown, refusedReads: world.refusedReads }).toEqual({ isShown: true, refusedReads: [] });
    await page.getByRole('link', { name: words.contact, exact: true }).waitFor();
    const editLinks = await page.getByRole('link', { name: words.edit, exact: true }).count();
    await page.getByTestId('order-detail-more-actions').click();
    await page.getByRole('menuitem', { name: words.cancel, exact: true }).click();
    const question = page.getByRole('dialog', { name: words.question, exact: true });
    await question.getByRole('button', { name: words.yes, exact: true }).waitFor();
    return { orderId, world, notice, question, editLinks };
  };
  const shoot = (name: string, { language, device }: (typeof CASES)[number]) =>
    page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/doubt-${name}-${language}-${device}.png` });

  it.each(CASES)(
    'cancels with the answer that it was never sent, then shows no doubt and no second form ($language, $device)',
    async (given) => {
      const { words } = given;
      const { orderId, world, notice, question, editLinks } = await asked(given);
      const isTooWide = await overflowsSideways(page);
      await shoot('cancel-question', given);
      await question.getByRole('button', { name: words.no, exact: true }).click();
      const form = page.getByTestId('order-detail-cancel-dialog');
      await form.getByText(words.saved).waitFor();
      await shoot('cancel-form', given);
      await form.getByTestId('order-ops-dialog-save').click();
      await form.waitFor({ state: 'detached' });
      await notice.waitFor({ state: 'detached' });

      const input = expect.objectContaining({ neverSentParcelIds: [PARCEL_ID] }) as unknown;
      expect([editLinks, isTooWide]).toEqual([0, false]);
      expect(world.cancels).toEqual([{ id: orderId, input }]);
      expect(await page.getByRole('dialog').count()).toBe(0);
      await shoot('cancelled', given);
      await setDisplayLanguage(page, 'en');
    },
  );

  it.each(CASES)(
    'keeps saying that the order is shipped, not cancelled, once the page has read it again ($language, $device)',
    async (given) => {
      const { words } = given;
      const { world, notice, question } = await asked(given);
      await question.getByRole('button', { name: words.yes, exact: true }).click();
      const answer = page.getByRole('dialog');
      await answer.getByRole('textbox', { name: words.number }).fill('T-1');
      const readsBefore = world.detailReads;
      await answer.getByRole('button', { name: words.hasIt, exact: true }).click();

      const shipped = page.getByRole('dialog', { name: words.shipped, exact: true });
      await shipped.getByText(words.takeBack).waitFor();
      await expect.poll(() => world.detailReads).toBeGreaterThan(readsBefore);
      await notice.waitFor({ state: 'detached' });

      expect(await shipped.isVisible()).toBe(true);
      expect(await page.getByTestId('order-detail-cancel-dialog').count()).toBe(0);
      expect(world.answers).toEqual([{ parcelId: PARCEL_ID, answer: 'carrierHasIt', trackingNumber: 'T-1' }]);
      expect(world.cancels).toEqual([]);
      await shoot('cancel-shipped', given);
      await shipped.getByRole('button').first().click();
      await shipped.waitFor({ state: 'detached' });
      await setDisplayLanguage(page, 'en');
    },
  );
});
