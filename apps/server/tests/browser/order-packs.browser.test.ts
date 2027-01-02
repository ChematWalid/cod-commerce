import { ORDER_DETAIL_TEST_ID } from '@cod/shared';
import { type Browser, chromium, type Locator, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { assertNoPageError, loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { ADMIN_API, answerFor, heldSubmitOf, PACK_REFUSED } from './packs-answers';
import { type PlacedOrder, placeOrder, storeAndVariant } from './dispatch-fixtures';
import { type ColourPack, createColourPack, packLineOf, removeColourPack } from './packs-fixtures';
import { dispatchedOrders, parcelEnds } from './returns-fixtures';

const runId = Date.now().toString(36);
const ORIGIN = new URL(DASHBOARD_URL).origin;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };

const TEXTS = {
  en: {
    ...{ comma: ',', name: /^Full name/, phone: /^Phone/, wilaya: /^Wilaya/, commune: /^Commune/ },
    ...{ search: 'Search by name or SKU', add: /^Add selected/, use: 'Use this choice', still: 'Still to choose' },
    ...{ choose: /^Choose the products of/, inPack: 'In the pack', back: 'Goods are coming back' },
    ...{ openReturn: 'Open the return', paid: 'Yes, everything was paid' },
  },
  ar: {
    ...{ comma: '،', name: /^الاسم الكامل/, phone: /^الهاتف/, wilaya: /^الولاية/, commune: /^البلدية/ },
    ...{ search: 'ابحث بالاسم أو رمز SKU', add: /^إضافة المحدد/, use: 'اعتمد هذا الاختيار', still: 'بقي أن تختار' },
    ...{ choose: /^اختر منتجات/, inPack: 'في الحزمة', back: 'سلع ستعود' },
    ...{ openReturn: 'فتح المرتجع', paid: 'نعم، دُفع كل شيء' },
  },
} as const;
type Language = keyof typeof TEXTS;
interface Screen {
  readonly language: Language;
  readonly device: 'desktop' | 'phone';
}
const SCREENS: readonly Screen[] = [
  { language: 'en', device: 'desktop' },
  { language: 'en', device: 'phone' },
  { language: 'ar', device: 'desktop' },
  { language: 'ar', device: 'phone' },
];

const REFUSED_EN =
  "A pack in this order can't be ordered as it is: its products were not chosen, have changed or are unavailable. Choose its products again.";

const plain = (text: string): string => text.replace(/[\u2066-\u2069]/gu, '').replaceAll('\u00a0', ' ');
const textOf = async (locator: Locator): Promise<string> => plain(await locator.innerText());
const overflowsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
const open = (page: Page, path: string) => page.goto(`${DASHBOARD_URL}${path}`, { waitUntil: 'domcontentloaded' });

const linesOf = (page: Page) => page.getByTestId('order-form-lines-list');
const packDialog = (page: Page) => page.getByTestId('order-form-pack-dialog');

describe('packs in the dashboard', () => {
  let browser: Browser;
  let page: Page;
  let pack: ColourPack;
  let placed: readonly PlacedOrder[];
  let delivered: readonly PlacedOrder[];

  const showIn = async ({ language, device }: Screen): Promise<void> => {
    await setDisplayLanguage(page, language);
    await page.setViewportSize(device === 'phone' ? PHONE : DESKTOP);
  };

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    pack = await createColourPack(setup, runId);
    const { storeId } = await storeAndVariant(setup, `${ORIGIN}/admin-api`);
    const order = { storeId, variantId: pack.variantId, items: [packLineOf(pack, pack.red)], confirm: false };
    const edited: PlacedOrder[] = [];
    for (const index of SCREENS.keys()) {
      edited.push(await placeOrder(setup, ORIGIN, { ...order, name: `Edit ${String(index)} ${runId}` }));
    }
    placed = edited;
    const items = [packLineOf(pack, pack.red), packLineOf(pack, pack.blue)];
    const buyers = SCREENS.map((_screen, index) => ({ name: `Back ${String(index)} ${runId}`, items }));
    delivered = await dispatchedOrders(browser, setup, `Packs ${runId}`, buyers);
    for (const sent of delivered) await parcelEnds(setup, sent, 'deliver');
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
    const { language, device } = screen;
    const texts = TEXTS[language];
    const orderFor = (orders: readonly PlacedOrder[]): string => orders[SCREENS.indexOf(screen)]?.id ?? '';
    const shoot = async (name: string): Promise<void> => {
      expect(await overflowsSideways(page)).toBe(false);
      const path = `${SCREENSHOT_DIR}/order-packs-${name}-${language}-${device}.png`;
      await page.screenshot({ animations: 'disabled', path });
    };
    const pickPack = async (): Promise<void> => {
      await page.getByTestId('order-form-add-products').click();
      await page.getByRole('searchbox', { name: texts.search }).fill(pack.title);
      await page.getByTestId('order-form-product-picker').getByRole('checkbox').first().click();
      await page.getByRole('button', { name: texts.add }).click();
    };
    const useColour = async (colour: string): Promise<void> => {
      await packDialog(page).getByRole('button', { name: colour, exact: true }).click();
      await packDialog(page).getByRole('button', { name: texts.use }).click();
      await packDialog(page).waitFor({ state: 'detached' });
    };

    beforeEach(() => showIn(screen));

    it('places a new order with a pack: asks for its choice, counts the same up and keeps another apart', async () => {
      await open(page, '/cod-orders/create');
      await pickPack();
      await packDialog(page).getByRole('button', { name: texts.use }).click();
      await expect.poll(() => textOf(packDialog(page).getByRole('alert'))).toContain(`${texts.still}: ${pack.shirt}`);
      const red = packDialog(page).getByRole('button', { name: 'Red', exact: true });
      await red.click();
      expect(await red.getAttribute('aria-pressed')).toBe('true');
      await shoot('dialog');
      await useColour('Red');

      await pickPack();
      await useColour('Red');
      await expect.poll(() => linesOf(page).getByRole('button', { name: texts.choose }).count()).toBe(1);
      await pickPack();
      await useColour('Blue');
      await expect.poll(() => linesOf(page).getByRole('button', { name: texts.choose }).count()).toBe(2);
      await expect.poll(() => textOf(linesOf(page))).toContain(`2 × ${pack.cap}`);
      await shoot('form');

      await page.getByRole('textbox', { name: texts.name }).fill(`New ${runId}`);
      await page.getByRole('textbox', { name: texts.phone }).fill('0555123457');
      await page.getByRole('combobox', { name: texts.wilaya }).selectOption('16');
      await page.getByRole('combobox', { name: texts.commune }).selectOption('1601');
      await expect.poll(() => page.getByTestId('order-form-submit').isEnabled()).toBe(true);
      await page.getByTestId('order-form-submit').click();
      await page.getByTestId(ORDER_DETAIL_TEST_ID).waitFor();
      await assertNoPageError(page);
    });

    it('changes the colour in an edit, and the order page shows what to pack', async () => {
      await open(page, `/cod-orders/${orderFor(placed)}`);
      const items = page.getByTestId('order-detail-items-table');
      await expect.poll(() => textOf(items)).toContain(texts.inPack);
      await expect.poll(() => textOf(items)).toMatch(new RegExp(`1 × ${pack.shirt}.*Red`, 'u'));

      await open(page, `/cod-orders/${orderFor(placed)}/edit`);
      await linesOf(page).getByRole('button', { name: texts.choose }).click();
      await useColour('Blue');
      await expect.poll(() => page.getByTestId('order-form-submit').isEnabled()).toBe(true);
      await page.getByTestId('order-form-submit').click();

      await page.getByTestId(ORDER_DETAIL_TEST_ID).waitFor();
      await expect.poll(() => textOf(items)).toMatch(new RegExp(`1 × ${pack.shirt}.*Blue`, 'u'));
      expect(await textOf(items)).toContain(`2 × ${pack.cap}`);
      await shoot('order-page');
    });

    it('takes back one product of a pack bought in two colours, each row telling its pack apart', async () => {
      await open(page, `/cod-orders/${orderFor(delivered)}`);
      await page.getByTestId(ORDER_DETAIL_TEST_ID).waitFor();
      await page.getByTestId('order-detail-more-actions').click();
      await page.getByRole('menuitem', { name: texts.back }).click();
      const dialog = page.getByTestId('order-goods-back');
      await dialog.getByRole('button', { name: texts.paid, exact: true }).click();
      const counts = dialog.getByRole('list').getByRole('group');
      await expect.poll(() => counts.count()).toBe(4);

      const names = await counts.evaluateAll((groups) => groups.map((group) => group.getAttribute('aria-label') ?? ''));
      expect(new Set(names).size).toBe(4);
      const isCapOfBlue = (name: string): boolean =>
        plain(name).includes(`${pack.cap}${texts.comma}`) && name.includes('Blue');
      expect(names.filter(isCapOfBlue)).toHaveLength(1);
      await counts.nth(names.findIndex(isCapOfBlue)).locator('input').fill('1');
      await shoot('goods-back');
      const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/returns'));
      await dialog.getByRole('button', { name: texts.openReturn, exact: true }).click();

      const { items } = (await sent).postDataJSON() as { items: { componentId: string | null; quantity: number }[] };
      expect(items).toEqual([expect.objectContaining({ componentId: expect.any(String) as string, quantity: 1 })]);
      await dialog.getByRole('link').waitFor();
    });
  });

  it('marks the pack the server refuses on save, says so once, and opens Save again once it is solved', async () => {
    await showIn({ language: 'en', device: 'desktop' });
    await open(page, `/cod-orders/${placed[0]?.id ?? ''}/edit`);
    await linesOf(page).getByRole('button', { name: 'One more' }).first().click();
    const save = page.getByTestId('order-form-submit');
    await expect.poll(() => save.isEnabled()).toBe(true);
    await answerFor(page, ['OrderOpsEditOrder', 'OrderOpsEditPreview'], () => PACK_REFUSED(pack.variantId));
    await save.click();

    const reason = linesOf(page).getByText('This pack has changed. Choose its products again.');
    await reason.waitFor();
    await expect.poll(() => save.isDisabled()).toBe(true);
    await page.getByRole('textbox', { name: /^Note/ }).fill('Call first');
    expect(await reason.isVisible()).toBe(true);
    expect(await save.isDisabled()).toBe(true);
    await page.getByTestId('order-form-submit-reason').getByText('Choose the products of the marked packs').waitFor();
    expect(await page.getByRole('alert').filter({ hasText: REFUSED_EN }).count()).toBe(1);

    await page.unroute(ADMIN_API);
    await linesOf(page).getByRole('button', { name: TEXTS.en.choose }).click();
    await packDialog(page)
      .getByRole('button', { name: /^(Red|Blue)$/, pressed: false })
      .first()
      .click();
    await packDialog(page).getByRole('button', { name: TEXTS.en.use }).click();
    await expect.poll(() => save.isEnabled()).toBe(true);
    expect(await reason.count()).toBe(0);
  });

  it('says the payment is settled when that is what closes the edit', async () => {
    await showIn({ language: 'en', device: 'desktop' });
    await answerFor(page, ['OrderOpsOrderDetail'], async (route) => {
      const answer = (await (await route.fetch()).json()) as { data: { codOrderDetail: object } };
      const codOrderDetail = { ...answer.data.codOrderDetail, paymentEditable: false, allowedActions: [] };
      return { ...answer, data: { ...answer.data, codOrderDetail } };
    });

    await open(page, `/cod-orders/${placed[0]?.id ?? ''}/edit`);

    const blocked = page.getByTestId('order-edit-blocked').getByText("This order's payment is settled");
    await blocked.waitFor();
    expect(await blocked.isVisible()).toBe(true);
  });

  it('shows the reviewer of a held order what is in its packs', async () => {
    await showIn({ language: 'ar', device: 'phone' });
    await page.route(/\/spam\/held(\?|$)/, (route) => route.fulfill({ json: heldSubmitOf(pack) }));

    await open(page, '/cod-orders/spam');

    const card = page.locator('[data-hold-id]').filter({ visible: true });
    await expect.poll(() => textOf(card)).toContain(`2 × ${pack.title}`);
    expect(await textOf(card)).toContain('لكل حزمة');
    expect(await textOf(card)).toContain(`1 × ${pack.shirt} Red`);
    expect(await overflowsSideways(page)).toBe(false);
    await page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/order-packs-held-ar-phone.png` });
  });
});
