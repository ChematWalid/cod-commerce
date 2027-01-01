import type { RecordAcceptanceBody } from '@cod/shared';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ACCEPTANCE_SCREENS as SCREENS,
  ACCEPTANCE_TEXTS,
  acceptanceCard,
  acceptanceDialog,
  chooseAction,
  openOrder,
  quotedAfter,
  requotedAfter,
  shootAcceptance,
  showIn,
} from './acceptance-fixtures';
import { removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { type PlacedOrder, storeAndVariant } from './dispatch-fixtures';
import { type ColourPack, createColourPack, packLineOf, removeColourPack } from './packs-fixtures';
import { dispatchedOrders, parcelEnds } from './returns-fixtures';

const runId = Date.now().toString(36);
const ORIGIN = new URL(DASHBOARD_URL).origin;

describe('what a buyer kept, on the order page', () => {
  let browser: Browser;
  let page: Page;
  let pack: ColourPack;
  let ordinary: readonly PlacedOrder[];
  let packed: readonly PlacedOrder[];
  let returned: readonly PlacedOrder[];

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    pack = await createColourPack(setup, runId);
    const { variantId } = await storeAndVariant(setup, `${ORIGIN}/admin-api`);
    const shirts = [{ variantId, quantity: 3 }];
    const packs = [packLineOf(pack, pack.red)];
    const buyers = SCREENS.flatMap((_screen, index) => [
      { name: `Part ${String(index)} ${runId}`, items: shirts },
      { name: `Pack ${String(index)} ${runId}`, items: packs },
      { name: `Back ${String(index)} ${runId}`, items: shirts },
    ]);
    const orders = await dispatchedOrders(browser, setup, `Kept ${runId}`, buyers);
    const each = (kind: number) => orders.filter((_order, index) => index % 3 === kind);
    [ordinary, packed, returned] = [each(0), each(1), each(2)];
    for (const order of [...ordinary, ...packed]) await parcelEnds(setup, order, 'deliver');
    for (const order of returned) await parcelEnds(setup, order, 'return');
    await setup.context().close();
  }, 300_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    await setDisplayLanguage(cleanup, 'en');
    await removeColourPack(cleanup, pack);
    await removeAccountsNamed(cleanup, runId);
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
  });

  afterEach(async () => {
    await page.context().close();
  });

  describe.each(SCREENS)('in $language on a $device', (screen) => {
    const texts = ACCEPTANCE_TEXTS[screen.language];
    const orderFor = (orders: readonly PlacedOrder[]): string => orders[SCREENS.indexOf(screen)]?.id ?? '';
    const saved = () =>
      page.waitForResponse(
        (response) => response.request().method() === 'PUT' && response.url().endsWith('/acceptance'),
      );

    beforeEach(() => showIn(page, screen));

    it('records, corrects and undoes what was kept, starting at "Goods are coming back"', async () => {
      const id = orderFor(ordinary);
      const dialog = acceptanceDialog(page);
      await chooseAction(page, id, texts.back);
      const goodsBack = page.getByTestId('order-goods-back');
      await goodsBack.getByRole('button', { name: texts.yes, exact: true }).waitFor();
      await shootAcceptance(page, 'paid-in-full', screen);
      await goodsBack.getByRole('button', { name: texts.no, exact: true }).click();

      const group = dialog.getByRole('group', { name: texts.kept, exact: true });
      await expect.poll(() => group.evaluate((element) => element === document.activeElement)).toBe(true);
      const save = dialog.getByRole('button', { name: texts.save, exact: true });
      const less = dialog.getByRole('button', { name: texts.less, exact: true });
      expect(await save.isDisabled()).toBe(true);
      await dialog.getByLabel(texts.cash).fill(await quotedAfter(page, texts.from, () => less.click()));
      await shootAcceptance(page, 'record', screen);
      await save.click();

      await dialog.waitFor({ state: 'detached' });
      await page.getByText(texts.partly, { exact: true }).first().waitFor();
      await shootAcceptance(page, 'card', screen);

      await acceptanceCard(page).getByRole('button', { name: texts.correct, exact: true }).click();
      await dialog.getByLabel(texts.cash).fill(await requotedAfter(page, texts.from, () => less.click()));
      expect(await save.isDisabled()).toBe(true);
      await dialog.getByLabel(texts.reason).fill('Counted again');
      await shootAcceptance(page, 'correct', screen);
      await save.click();
      await dialog.waitFor({ state: 'detached' });

      await chooseAction(page, id, texts.menu);
      await dialog.getByRole('button', { name: texts.took, exact: true }).click();
      await dialog.getByLabel(texts.reason).fill('The courier was wrong');
      await shootAcceptance(page, 'undo', screen);
      await dialog.getByRole('button', { name: texts.took, exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      await acceptanceCard(page).waitFor({ state: 'detached' });
    });

    it('asks for each product of a pack under the name of the pack', async () => {
      const dialog = acceptanceDialog(page);
      await chooseAction(page, orderFor(packed), texts.record);
      const products = dialog.getByRole('list', { name: pack.title, exact: true });
      await expect.poll(() => products.getByRole('listitem').count()).toBe(2);
      const caps = products.getByRole('listitem').filter({ hasText: pack.cap });
      const less = caps.getByRole('button', { name: texts.less, exact: true });
      await dialog.getByLabel(texts.cash).fill(await quotedAfter(page, texts.from, () => less.click()));
      await shootAcceptance(page, 'pack', screen);
      const answered = saved();
      await dialog.getByRole('button', { name: texts.save, exact: true }).click();

      const { kept } = (await answered).request().postDataJSON() as RecordAcceptanceBody;
      expect(kept.map(({ quantity }) => quantity)).toEqual([1, 1]);
      expect(kept.every(({ componentId }) => componentId !== null)).toBe(true);
      await acceptanceCard(page).waitFor();
    });

    it('asks a returned parcel for its cash from the order menu too, under a label that fits it', async () => {
      await chooseAction(page, orderFor(returned), texts.record);
      const dialog = acceptanceDialog(page);
      await dialog.getByLabel(texts.amount).waitFor();
      expect(await dialog.getByRole('button', { name: texts.less, exact: true }).count()).toBe(0);
      await shootAcceptance(page, 'returned-menu', screen);
    });

    it('asks only for the cash of a parcel that came back, from the tracking drawer', async () => {
      const id = orderFor(returned);
      await page.goto(`${DASHBOARD_URL}/tracking?orderId=${id}`, { waitUntil: 'domcontentloaded' });
      const drawer = page.getByTestId('tracking-drawer');
      const ask = drawer.getByRole('link', { name: texts.paid, exact: true });
      await ask.waitFor();
      await shootAcceptance(page, 'drawer', screen);
      await ask.click();

      const dialog = acceptanceDialog(page);
      await dialog.getByLabel(texts.amount).fill('500');
      expect(await dialog.getByRole('button', { name: texts.less, exact: true }).count()).toBe(0);
      await shootAcceptance(page, 'returned', screen);
      await dialog.getByRole('button', { name: texts.save, exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      expect(new URL(page.url()).search).toBe('');
      await openOrder(page, id);
      await page.getByText(texts.returned, { exact: true }).first().waitFor();
    });
  });
});
