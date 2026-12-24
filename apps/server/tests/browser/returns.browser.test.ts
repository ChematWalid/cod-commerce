import { ACCOUNT_MENU_TEST_ID } from '@cod/plugin-merchant-shell';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, loginAsOwner, setDisplayLanguage } from './dashboard-session';
import type { PlacedOrder } from './dispatch-fixtures';
import {
  dispatchedOrders,
  openAfterDelivery,
  parcelEnds,
  processElsewhere,
  returnIdOf,
  takeOverSession,
  typeOnArabicLayout,
} from './returns-fixtures';
import { SECOND_BUSINESS_OWNER_EMAIL, switchableStores } from './store-switcher-fixtures';
import { addActiveMember, uniqueEmail } from './team-fixtures';

const runId = Date.now().toString(36);
const RETURNS_URL = `${DASHBOARD_URL}/tracking/returns`;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };

const rows = (page: Page) => page.getByTestId('returns-row').filter({ visible: true });
const rowOf = (page: Page, { orderNumber }: PlacedOrder) => rows(page).filter({ hasText: orderNumber });
const dialog = (page: Page) => page.getByRole('dialog').first();
const shoot = (page: Page, name: string) =>
  page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/returns-${name}.png` });
const overflowsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

describe('returns', () => {
  let browser: Browser;
  let page: Page;
  let refused: PlacedOrder;
  let raced: PlacedOrder;
  let racedId: string;
  let broughtBack: PlacedOrder;
  let scanned: PlacedOrder;

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    await setDisplayLanguage(setup, 'en');
    await addActiveMember(browser, setup, uniqueEmail('returns'));
    const names = [`Amina ${runId}`, `Karim ${runId}`, `Lila ${runId}`, `Nadia ${runId}`];
    const placed = await dispatchedOrders(setup, `Courier ${runId}`, names);
    [refused, raced, broughtBack, scanned] = placed as [PlacedOrder, PlacedOrder, PlacedOrder, PlacedOrder];
    await parcelEnds(setup, refused, 'return');
    await parcelEnds(setup, raced, 'return');
    await parcelEnds(setup, scanned, 'return');
    await parcelEnds(setup, broughtBack, 'deliver');
    await openAfterDelivery(setup, broughtBack);
    await returnIdOf(setup, refused);
    racedId = await returnIdOf(setup, raced);
    await returnIdOf(setup, scanned);
    await setup.context().close();
  }, 300_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    await removeAccountsNamed(cleanup, runId);
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
    await page.goto(RETURNS_URL, { waitUntil: 'domcontentloaded' });
    // A language switch before the shell has drawn it would take the stock menu, which merchants never see.
    await page.getByTestId(ACCOUNT_MENU_TEST_ID).waitFor();
  });

  afterEach(async () => {
    await page.context().close();
  });

  it('lists what is to process, keeps the filters in the address and says when nothing matches', async () => {
    for (const order of [refused, raced, broughtBack]) await rowOf(page, order).waitFor();
    await shoot(page, 'list-en');

    await page.getByRole('searchbox', { name: 'Search order, tracking, name, phone' }).fill(refused.orderNumber);
    await expect.poll(() => rows(page).count()).toBe(1);
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toContain(refused.orderNumber);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await rowOf(page, refused).waitFor();
    await page.getByRole('searchbox', { name: 'Search order, tracking, name, phone' }).fill(`nobody-${runId}`);
    await page.getByText('No return matches').waitFor();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await rowOf(page, raced).waitFor();
  });

  it('splits what arrived, processes it once and shows the result', async () => {
    await rowOf(page, refused)
      .getByRole('button', { name: /Process the return/ })
      .click();
    const form = dialog(page);
    await form.getByRole('textbox', { name: /^Damaged/ }).fill('5');
    await expect.poll(() => form.innerText()).toContain('You can enter at most 1.');
    await expect.poll(() => form.innerText()).toContain('Back to stock 0 · Damaged 1');
    await form.getByRole('button', { name: "Some units didn't arrive?" }).click();
    await form.getByRole('textbox', { name: /^Didn't arrive/ }).fill('1');
    await expect.poll(() => form.innerText()).toContain("Back to stock 0 · Damaged 0 · Didn't arrive 1");
    await form.getByRole('textbox', { name: /^Team notes/ }).fill('Empty box');
    await shoot(page, 'dialog-en');
    // While the write is held, neither Escape nor Close may hide its outcome.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/orders/returns/process/*', async (route) => {
      await held;
      await route.continue();
    });
    await form.getByRole('button', { name: 'Process return' }).click();
    await expect.poll(() => form.getByRole('button', { name: 'Close' }).isDisabled()).toBe(true);
    await page.keyboard.press('Escape');
    expect(await form.getByRole('button', { name: 'Close' }).isVisible()).toBe(true);
    // Browser Back does remove the dialog, and the outcome is still told.
    await page.goBack();
    await form.waitFor({ state: 'hidden' });
    release();

    await page.getByText('Return processed').first().waitFor();
    await expect.poll(() => rowOf(page, refused).count()).toBe(0);
    await page.getByRole('tab', { name: /Processed/ }).click();
    await rowOf(page, refused)
      .getByRole('button', { name: /See the result/ })
      .click();
    await expect.poll(() => dialog(page).innerText()).toContain("Didn't arrive 1");
  });

  it('opens a plain link to a return, and says why when somebody else processed it first', async () => {
    // As another page or a message links it: unquoted, and longer than a JavaScript number holds.
    await page.goto(`${RETURNS_URL}?returnId=${racedId}`, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => dialog(page).innerText()).toContain(raced.orderNumber);
    await processElsewhere(page, racedId);
    await dialog(page).getByRole('button', { name: 'Process return' }).click();

    await page.getByText('Someone already processed this return.').first().waitFor();
    await dialog(page).waitFor({ state: 'hidden' });
    await expect.poll(() => rowOf(page, raced).count()).toBe(0);
  });

  it('works in Arabic on a phone, where a return opened by mistake is cancelled', async () => {
    await setDisplayLanguage(page, 'ar');
    await page.setViewportSize(PHONE);
    await page.goto(RETURNS_URL, { waitUntil: 'domcontentloaded' });
    await rowOf(page, broughtBack).waitFor();
    expect(await overflowsSideways(page)).toBe(false);
    await shoot(page, 'list-ar-phone');

    await rowOf(page, broughtBack)
      .getByRole('button', { name: /معالجة مرتجع الطلب/ })
      .click();
    await dialog(page).getByRole('button', { name: 'إلغاء هذا المرتجع' }).waitFor();
    expect(await overflowsSideways(page)).toBe(false);
    await shoot(page, 'dialog-ar-phone');
    await dialog(page).getByRole('button', { name: 'إلغاء هذا المرتجع' }).click();
    await page.getByRole('button', { name: 'إلغاء المرتجع', exact: true }).click();

    await page.getByText('أُلغي المرتجع').first().waitFor();
    await expect.poll(() => rowOf(page, broughtBack).count()).toBe(0);
    // The account menu that holds the language is hidden on a phone.
    await page.setViewportSize(DESKTOP);
    await setDisplayLanguage(page, 'en');
  });

  it('scans on a phone in Arabic: a miss, a hit, the same code again, then all back to stock', async () => {
    await setDisplayLanguage(page, 'ar');
    await page.setViewportSize(PHONE);
    await page.goto(RETURNS_URL, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'مسح ضوئي للمرتجعات' }).click();
    const sheet = page.getByTestId('returns-scan');
    const input = sheet.getByRole('textbox', { name: 'رقم التتبع أو رقم الطلب' });
    const scan = async (code: string) => {
      await expect.poll(() => input.evaluate((field) => field === document.activeElement)).toBe(true);
      await page.keyboard.type(code);
      await page.keyboard.press('Enter');
    };

    await scan(`nothing-${runId}`);
    await sheet.getByRole('status').filter({ hasText: 'لا يوجد مرتجع أو طلب بهذا الرمز' }).waitFor();
    // The first hit arrives as an Arabic layout sends it, and is still found.
    await expect.poll(() => input.evaluate((field) => field === document.activeElement)).toBe(true);
    await typeOnArabicLayout(page, scanned.orderNumber);
    await page.keyboard.press('Enter');
    await page.getByTestId('returns-dialog').getByRole('button', { name: 'معالجة المرتجع' }).waitFor();
    // A scan into the form is put back, in the notes and in a count.
    const notes = page.getByTestId('returns-dialog').locator('textarea');
    const damaged = page.getByTestId('returns-dialog').locator('input[inputmode="numeric"]').first();
    await notes.fill('علبة');
    for (const field of [notes, damaged]) {
      const before = await field.inputValue();
      await field.focus();
      await page.keyboard.type(scanned.orderNumber);
      await page.keyboard.press('Enter');
      await expect.poll(() => field.inputValue()).toBe(before);
    }
    // A scan over the open dialog is heard, and processes nothing.
    await page.keyboard.type(scanned.orderNumber);
    await page.keyboard.press('Enter');
    await page.getByTestId('returns-dialog').getByText('موجود في القائمة من قبل').waitFor();
    await page.getByTestId('returns-dialog').getByRole('button', { name: 'إغلاق' }).click();
    await scan(scanned.orderNumber);
    await sheet.getByRole('status').filter({ hasText: 'موجود في القائمة من قبل' }).waitFor();
    await expect.poll(() => sheet.getByRole('listitem').filter({ hasText: scanned.orderNumber }).count()).toBe(1);
    expect(await overflowsSideways(page)).toBe(false);
    await shoot(page, 'scan-ar-phone');

    await sheet.getByRole('button', { name: /^إلى المخزون/ }).click();
    await page
      .getByRole('button', { name: /^إلى المخزون/ })
      .last()
      .click();
    await sheet.getByRole('status').filter({ hasText: 'تمت معالجة' }).waitFor();
    await sheet.getByText('تمت المعالجة', { exact: true }).waitFor();
    await shoot(page, 'scan-done-ar-phone');
    await sheet.getByRole('button', { name: /^إزالة الطلب/ }).click();
    await expect.poll(() => sheet.getByRole('listitem').count()).toBe(0);
    await expect.poll(() => input.evaluate((field) => field === document.activeElement)).toBe(true);
    // The panel stays open when the window changes size, and would cover the account menu.
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'hidden' });
    await page.setViewportSize(DESKTOP);
    await setDisplayLanguage(page, 'en');
  });

  it('shows nothing of another business that a second tab moved to', async () => {
    await page.getByRole('button', { name: 'Scan returns' }).click();
    const sheet = page.getByTestId('returns-scan');
    const elsewhere = await (await browser.newContext()).newPage();
    await loginAsOwner(elsewhere, DASHBOARD_URL, SECOND_BUSINESS_OWNER_EMAIL);
    const [theirs] = await switchableStores(elsewhere);
    await takeOverSession(page, elsewhere);
    await elsewhere.context().close();

    const input = sheet.getByRole('textbox', { name: 'Tracking or order number' });
    await input.fill(scanned.orderNumber);
    await input.press('Enter');

    await sheet.getByRole('status').filter({ hasText: 'Another tab changed the store' }).waitFor();
    expect(await sheet.getByRole('listitem').count()).toBe(0);
    const shown = await page.locator('body').innerText();
    for (const secret of [SECOND_BUSINESS_OWNER_EMAIL, theirs?.name ?? '', theirs?.subdomain ?? '']) {
      expect(shown).not.toContain(secret);
    }
  });
});
