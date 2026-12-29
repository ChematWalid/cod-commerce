import { ORDER_DETAIL_TEST_ID } from '@cod/shared';
import { type Browser, chromium, type Locator, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { assertNoPageError, loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { type PlacedOrder, placeOrder, storeAndVariant } from './dispatch-fixtures';
import { type ColourPack, createColourPack, packLineOf, removeColourPack } from './packs-fixtures';
import { dispatchedOrders, parcelEnds } from './returns-fixtures';

const runId = Date.now().toString(36);
const ORIGIN = new URL(DASHBOARD_URL).origin;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };

const SCREENS = [
  {
    language: 'en',
    comma: ',',
    ...{ size: DESKTOP, name: 'Full name', phone: 'Phone', wilaya: 'Wilaya', commune: 'Commune' },
    ...{ search: 'Search by name or SKU', add: /^Add selected/, use: 'Use this choice', still: 'Still to choose' },
    ...{ choose: /^Choose the products of/, inPack: 'In the pack', back: 'Goods are coming back' },
  },
  {
    language: 'ar',
    comma: '،',
    ...{ size: PHONE, name: 'الاسم الكامل', phone: 'الهاتف', wilaya: 'الولاية', commune: 'البلدية' },
    ...{ search: 'ابحث بالاسم أو رمز SKU', add: /^إضافة المحدد/, use: 'اعتمد هذا الاختيار', still: 'بقي أن تختار' },
    ...{ choose: /^اختر منتجات/, inPack: 'في الحزمة', back: 'سلع ستعود' },
  },
] as const;

const plain = (text: string): string => text.replace(/[\u2066-\u2069]/gu, '');
const textOf = async (locator: Locator): Promise<string> => plain(await locator.innerText());
const overflowsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
const open = (page: Page, path: string) => page.goto(`${DASHBOARD_URL}${path}`, { waitUntil: 'domcontentloaded' });

describe.each(SCREENS)('packs in the dashboard ($language)', (screen) => {
  const { language, comma, size } = screen;
  const linesOf = (page: Page) => page.getByTestId('order-form-lines-list');
  const packDialog = (page: Page) => page.getByTestId('order-form-pack-dialog');
  const shoot = async (page: Page, name: string): Promise<void> => {
    expect(await overflowsSideways(page)).toBe(false);
    await page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/order-packs-${name}-${language}.png` });
  };
  let browser: Browser;
  let page: Page;
  let pack: ColourPack;
  let placed: PlacedOrder;
  let delivered: PlacedOrder;

  const addPack = async (colour: string): Promise<void> => {
    await page.getByTestId('order-form-add-products').click();
    await page.getByRole('searchbox', { name: screen.search }).fill(pack.title);
    await page.getByTestId('order-form-product-picker').getByRole('checkbox').first().click();
    await page.getByRole('button', { name: screen.add }).click();
    await packDialog(page).getByRole('button', { name: colour, exact: true }).click();
    await packDialog(page).getByRole('button', { name: screen.use }).click();
    await packDialog(page).waitFor({ state: 'detached' });
  };

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    pack = await createColourPack(setup, `${runId}${language}`);
    const { storeId } = await storeAndVariant(setup, `${ORIGIN}/admin-api`);
    const order = { storeId, variantId: pack.variantId, confirm: false };
    placed = await placeOrder(setup, ORIGIN, { ...order, name: `Edit ${runId}`, items: [packLineOf(pack, pack.red)] });
    const back = { name: `Back ${runId}`, items: [packLineOf(pack, pack.red), packLineOf(pack, pack.blue)] };
    const [sent] = await dispatchedOrders(browser, setup, `Packs ${runId}`, [back]);
    delivered = sent as PlacedOrder;
    await parcelEnds(setup, delivered, 'deliver');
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
    await setDisplayLanguage(page, language);
    // Only now: the account menu that holds the language is hidden on a phone.
    await page.setViewportSize(size);
  });

  afterEach(async () => {
    await page.context().close();
  });

  it('places a new order with a pack: asks for its choice, counts the same up and keeps another apart', async () => {
    await open(page, '/cod-orders/create');
    await page.getByTestId('order-form-add-products').click();
    await page.getByRole('searchbox', { name: screen.search }).fill(pack.title);
    await page.getByTestId('order-form-product-picker').getByRole('checkbox').first().click();
    await page.getByRole('button', { name: screen.add }).click();
    await packDialog(page).getByRole('button', { name: screen.use }).click();
    await expect.poll(() => textOf(packDialog(page).getByRole('alert'))).toContain(`${screen.still}: ${pack.shirt}`);
    const red = packDialog(page).getByRole('button', { name: 'Red', exact: true });
    await red.click();
    expect(await red.getAttribute('aria-pressed')).toBe('true');
    await shoot(page, 'dialog');
    await packDialog(page).getByRole('button', { name: screen.use }).click();
    await packDialog(page).waitFor({ state: 'detached' });

    await addPack('Red');
    await expect.poll(() => linesOf(page).getByRole('button', { name: screen.choose }).count()).toBe(1);
    await addPack('Blue');
    await expect.poll(() => linesOf(page).getByRole('button', { name: screen.choose }).count()).toBe(2);
    await expect.poll(() => textOf(linesOf(page))).toContain(`2 × ${pack.cap}`);
    await shoot(page, 'form');

    await page.getByLabel(screen.name).fill(`New ${runId}`);
    await page.getByLabel(screen.phone).fill('0555123457');
    await page.getByLabel(screen.wilaya).click();
    await page.getByRole('option', { name: /^16 - / }).click();
    await page.getByLabel(screen.commune).click();
    await page.getByRole('option', { name: /Alger Centre|الجزائر الوسطى/ }).click();
    await expect.poll(() => page.getByTestId('order-form-submit').isEnabled()).toBe(true);
    await page.getByTestId('order-form-submit').click();
    await page.getByTestId(ORDER_DETAIL_TEST_ID).waitFor();
    await assertNoPageError(page);
  });

  it('changes the colour in an edit, and the order page shows what to pack', async () => {
    await open(page, `/cod-orders/${placed.id}`);
    const items = page.getByTestId('order-detail-items-table');
    await expect.poll(() => textOf(items)).toContain(screen.inPack);
    await expect.poll(() => textOf(items)).toMatch(new RegExp(`1 × ${pack.shirt}.*Red`, 'u'));

    await open(page, `/cod-orders/${placed.id}/edit`);
    await linesOf(page).getByRole('button', { name: screen.choose }).click();
    await packDialog(page).getByRole('button', { name: 'Blue', exact: true }).click();
    await packDialog(page).getByRole('button', { name: screen.use }).click();
    await expect.poll(() => page.getByTestId('order-form-submit').isEnabled()).toBe(true);
    await page.getByTestId('order-form-submit').click();

    await page.getByTestId(ORDER_DETAIL_TEST_ID).waitFor();
    await expect.poll(() => textOf(items)).toMatch(new RegExp(`1 × ${pack.shirt}.*Blue`, 'u'));
    expect(await textOf(items)).toContain(`2 × ${pack.cap}`);
    await shoot(page, 'order-page');
  });

  it('takes back one product of a pack bought in two colours, each row telling its pack apart', async () => {
    await open(page, `/cod-orders/${delivered.id}`);
    await page.getByTestId(ORDER_DETAIL_TEST_ID).waitFor();
    await page.getByTestId('order-detail-more-actions').click();
    await page.getByRole('menuitem', { name: screen.back }).click();
    const dialog = page.getByTestId('order-goods-back');
    const counts = dialog.getByRole('group');
    await expect.poll(() => counts.count()).toBe(4);

    const names = await counts.evaluateAll((groups) => groups.map((group) => group.getAttribute('aria-label') ?? ''));
    expect(new Set(names).size).toBe(4);
    const isCapOfBlue = (name: string): boolean => plain(name).includes(`${pack.cap}${comma}`) && name.includes('Blue');
    expect(names.filter(isCapOfBlue)).toHaveLength(1);
    await counts.nth(names.findIndex(isCapOfBlue)).locator('input').fill('1');
    await shoot(page, 'goods-back');
    const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/returns'));
    await dialog.getByRole('button').last().click();

    const { items } = (await sent).postDataJSON() as { items: { componentId: string | null; quantity: number }[] };
    expect(items).toEqual([expect.objectContaining({ componentId: expect.any(String) as string, quantity: 1 })]);
    await dialog.getByRole('link').waitFor();
  });
});
