import {
  ACCEPTANCE_ERROR_CODES,
  type AcceptanceBlock,
  acceptanceBlockCodeOf,
  type AcceptanceForm,
  TRACKING_ROUTES,
  type TrackingDetail,
} from '@cod/shared';
import { type Browser, chromium, type Locator, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ACCEPTANCE_SCREENS,
  ACCEPTANCE_TEXTS,
  acceptanceCard,
  acceptanceDialog,
  chooseAction,
  quotedAfter,
  shootAcceptance,
  showIn,
} from './acceptance-fixtures';
import { carriersApi, removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { type PlacedOrder, type PricedOrder, storeAndVariant } from './dispatch-fixtures';
import { ADMIN_API } from './packs-answers';
import { dispatchedOrders, parcelEnds } from './returns-fixtures';

const runId = `${Date.now().toString(36)}x`;
const ORIGIN = new URL(DASHBOARD_URL).origin;
const EN = ACCEPTANCE_TEXTS.en;
const SCREEN = { language: 'en', device: 'desktop' } as const;
const NOT_ALLOWED = "You don't have permission to do this. Ask the business owner.";
const RETURNS = [
  {
    ...{ id: '9007199254740897', kind: 'refused', restock: 1, damaged: 0, missing: 0 },
    ...{ moves: [{ name: 'Linen shirt', move: 'off-shelf', quantity: 1 }], countedSince: [] },
  },
];

interface AdminAnswer {
  readonly codOrderDetail?: { allowedActions: string[] };
  readonly effectivePermissions?: { permissions: string[] };
}

describe('what a buyer kept, when it cannot be saved', () => {
  let browser: Browser;
  let page: Page;
  let order: PlacedOrder;
  let corrected: PlacedOrder;
  let dialog: Locator;

  const formRoute = () => `**/orders/${order.id}/acceptance`;
  const answerForm = (change: Partial<AcceptanceForm>) =>
    page.route(formRoute(), async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const response = await route.fetch();
      return route.fulfill({ response, json: { ...((await response.json()) as object), ...change } });
    });
  const refuseSave = (body: object, sent: unknown[] = []) =>
    page.route(formRoute(), async (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      sent.push(route.request().postDataJSON());
      return route.fulfill({ status: 409, json: body });
    });
  const changeAnswer = (operation: string, change: (data: AdminAnswer) => void) =>
    page.route(ADMIN_API, async (route) => {
      if (!(route.request().postData() ?? '').includes(operation)) return route.fallback();
      const response = await route.fetch();
      const json = (await response.json()) as { data: AdminAnswer };
      change(json.data);
      return route.fulfill({ response, json });
    });
  const withoutAction = () =>
    changeAnswer('codOrderDetail', ({ codOrderDetail }) => {
      if (codOrderDetail === undefined) return;
      codOrderDetail.allowedActions = codOrderDetail.allowedActions.filter((name) => !name.endsWith('_acceptance'));
    });
  const withoutPermission = () =>
    changeAnswer('effectivePermissions', ({ effectivePermissions }) => {
      if (effectivePermissions === undefined) return;
      effectivePermissions.permissions = effectivePermissions.permissions.filter(
        (key) => !key.startsWith('orders.acceptance.'),
      );
    });
  const filled = async (): Promise<void> => {
    await chooseAction(page, order.id, EN.record);
    const less = dialog.getByRole('button', { name: EN.less, exact: true });
    await dialog.getByLabel(EN.cash).fill(await quotedAfter(page, EN.from, () => less.click()));
  };
  const save = () => dialog.getByRole('button', { name: EN.save, exact: true });
  const isFocused = (locator: Locator) => locator.evaluate((element) => element === document.activeElement);

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    const { variantId } = await storeAndVariant(setup, `${ORIGIN}/admin-api`);
    const items = [{ variantId, quantity: 3 }];
    const buyers = ['Refused', 'Corrected'].map((name) => ({ name: `${name} ${runId}`, items }));
    const placed = await dispatchedOrders(browser, setup, `Refused ${runId}`, buyers);
    [order, corrected] = placed as [PricedOrder, PricedOrder];
    for (const sent of placed) await parcelEnds(setup, sent, 'deliver');
    await setup.context().close();
  }, 180_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    await setDisplayLanguage(cleanup, 'en');
    await removeAccountsNamed(cleanup, runId);
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext()).newPage();
    dialog = acceptanceDialog(page);
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await showIn(page, SCREEN);
  });

  afterEach(async () => {
    await page.unrouteAll({ behavior: 'wait' });
    await page.context().close();
  });

  it('reads the form again when somebody changed it, and keeps what was typed', async () => {
    await refuseSave({ code: ACCEPTANCE_ERROR_CODES.CHANGED });
    await filled();
    const typed = await dialog.getByLabel(EN.cash).inputValue();
    const reread = page.waitForRequest(
      (request) => request.method() === 'GET' && request.url().endsWith('/acceptance'),
    );
    await save().click();

    await reread;
    const alert = dialog.getByRole('alert');
    await alert.getByText('Someone changed this order in the meantime.').waitFor();
    await expect.poll(() => isFocused(alert)).toBe(true);
    expect(await dialog.getByLabel(EN.cash).inputValue()).toBe(typed);
    await shootAcceptance(page, 'changed', SCREEN);
  });

  it('lists the processed returns it contradicts, and names them once agreed', async () => {
    const sent: unknown[] = [];
    await refuseSave({ code: ACCEPTANCE_ERROR_CODES.CONTRADICTED, returns: RETURNS, mayReverse: true }, sent);
    await filled();
    await save().click();
    await dialog.getByText('1 unit comes off the shelf.').waitFor();
    await shootAcceptance(page, 'contradicted', SCREEN);
    await dialog.getByRole('button', { name: 'Undo the returns and save', exact: true }).click();

    await expect.poll(() => sent.length).toBe(2);
    expect(sent[0]).not.toHaveProperty('reverseReturnIds');
    expect(sent[1]).toHaveProperty('reverseReturnIds', [RETURNS[0]?.id]);
  });

  it('says whom to ask when the member may not undo those returns', async () => {
    await refuseSave({ code: ACCEPTANCE_ERROR_CODES.CONTRADICTED, returns: RETURNS, mayReverse: false });
    await filled();
    await save().click();

    await dialog.getByText('Ask the business owner, or someone who can undo processed returns').waitFor();
    expect(await dialog.getByRole('button', { name: /save/i }).count()).toBe(0);
    await shootAcceptance(page, 'contradicted-refused', SCREEN);
  });

  it.each<[AcceptanceBlock, RegExp, RegExp | null]>([
    ['collected', /in a carrier collection/, null],
    ['not-now', /can't be changed on this order now/, /collection|payment|finance/i],
  ])('says why nothing can be saved: %s', async (blocked, says, hides) => {
    await answerForm({ blocked });
    await chooseAction(page, order.id, EN.record);

    const alert = dialog.getByRole('alert');
    await alert.waitFor();
    expect(await alert.innerText()).toMatch(says);
    if (hides !== null) expect(await dialog.innerText()).not.toMatch(hides);
    expect(await save().count()).toBe(0);
    await shootAcceptance(page, `blocked-${blocked}`, SCREEN);
  });

  it.each(ACCEPTANCE_SCREENS)(
    'takes only that everything was kept on a collected order: $language, $device',
    async (screen) => {
      const sent: unknown[] = [];
      await refuseSave({ code: acceptanceBlockCodeOf('collected') }, sent);
      await answerForm({ blocked: 'collected', onlyEverything: true });
      await showIn(page, screen);
      await page.goto(`${DASHBOARD_URL}/cod-orders/${order.id}?ask=kept`, { waitUntil: 'domcontentloaded' });
      await dialog.getByRole('alert').waitFor();
      await shootAcceptance(page, 'only-everything', screen);

      expect(await dialog.getByRole('spinbutton').count()).toBe(0);
      await dialog.getByRole('button', { name: ACCEPTANCE_TEXTS[screen.language].took, exact: true }).click();
      await expect.poll(() => sent.length).toBe(1);
      expect(sent[0]).toMatchObject({ seen: null, kept: [{ quantity: 3 }] });
      expect(await dialog.getByRole('alert').count()).toBe(1);
    },
  );

  it('shows the block a save meets only then', async () => {
    await refuseSave({ code: acceptanceBlockCodeOf('collected') });
    await filled();
    await save().click();

    await dialog.getByRole('alert').getByText('in a carrier collection').waitFor();
  });

  it('says who may, from the question and from a link, without the permission', async () => {
    await withoutPermission();
    await chooseAction(page, order.id, EN.back);
    const goodsBack = page.getByTestId('order-goods-back');
    await goodsBack.getByRole('button', { name: EN.no, exact: true }).click();
    await goodsBack.getByText(NOT_ALLOWED).waitFor();

    await page.goto(`${DASHBOARD_URL}/cod-orders/${order.id}?ask=kept`, { waitUntil: 'domcontentloaded' });
    await dialog.getByText(NOT_ALLOWED).waitFor();
    expect(await save().count()).toBe(0);
    await shootAcceptance(page, 'not-allowed', SCREEN);
  });

  it('says that a parcel may still arrive, not that a key is missing, on an order marked delivered', async () => {
    await withoutAction();
    await answerForm({ blocked: 'parcel-travelling' });
    await chooseAction(page, order.id, EN.back);
    await page.getByTestId('order-goods-back').getByRole('button', { name: EN.no, exact: true }).click();

    await dialog.getByText('A parcel of this order may still arrive.').waitFor();
    expect(await dialog.getByText(NOT_ALLOWED).count()).toBe(0);
    await shootAcceptance(page, 'blocked-travelling', SCREEN);
  });

  it('says why when the tracking link is opened after the end was corrected', async () => {
    const parcel = `${ORIGIN}${TRACKING_ROUTES.parcel.replace(':id', corrected.id)}`;
    const { end } = await carriersApi<TrackingDetail>(page, parcel);
    const correction = `${ORIGIN}${TRACKING_ROUTES.correctEnd.replace(':id', corrected.id)}`;
    await carriersApi(page, correction, 'POST', { endId: end?.id, to: 'on_the_way' });
    await page.goto(`${DASHBOARD_URL}/cod-orders/${corrected.id}?ask=kept`, { waitUntil: 'domcontentloaded' });

    await dialog.getByText('This order was not delivered yet').waitFor();
    expect(await dialog.getByText(NOT_ALLOWED).count()).toBe(0);
    expect(await save().count()).toBe(0);
  });

  it('offers to try again when the form could not be read', async () => {
    await page.route(formRoute(), (route) => route.fulfill({ status: 500, json: {} }));
    await chooseAction(page, order.id, EN.record);
    await dialog.getByRole('alert').getByText('This could not be loaded.').waitFor();
    await shootAcceptance(page, 'load-failed', SCREEN);

    await page.unroute(formRoute());
    await dialog.getByRole('button', { name: 'Try again' }).click();
    await dialog.getByLabel(EN.cash).waitFor();
  });

  it('records with the keyboard alone', async () => {
    await page.goto(`${DASHBOARD_URL}/cod-orders/${order.id}?ask=kept`, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => isFocused(dialog.getByRole('group', { name: EN.kept, exact: true }))).toBe(true);
    await page.keyboard.press('Tab');
    expect(await isFocused(dialog.getByRole('button', { name: EN.less, exact: true }))).toBe(true);
    const cash = await quotedAfter(page, EN.from, () => page.keyboard.press('Enter'));
    for (let press = 0; press < 3; press += 1) await page.keyboard.press('Tab');
    expect(await isFocused(dialog.getByLabel(EN.cash))).toBe(true);
    await page.keyboard.type(cash);
    await page.keyboard.press('Enter');

    await dialog.waitFor({ state: 'detached' });
    await acceptanceCard(page).waitFor();
  });
});
