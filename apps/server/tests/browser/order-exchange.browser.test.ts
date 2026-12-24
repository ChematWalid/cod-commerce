import { ORDER_DETAIL_TEST_ID } from '@cod/shared';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import type { PlacedOrder } from './dispatch-fixtures';
import { dispatchedOrders, parcelEnds } from './returns-fixtures';
import { addActiveMember, uniqueEmail } from './team-fixtures';

/**
 * The demo courier does not exchange, so this proves the refused side and "Goods are coming back". The form, the
 * money wording and the card on both orders need a courier that supports exchanges.
 */
const runId = Date.now().toString(36);
const PHONE = { width: 375, height: 812 };
const UNSUPPORTED_AR = 'حساب التوصيل الذي سلّم هذا الطلب لا يقوم بالاستبدال';

const shoot = (page: Page, name: string) =>
  page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/exchange-${name}.png` });
const overflowsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
const openMenu = async (page: Page, { id }: PlacedOrder): Promise<void> => {
  await page.goto(`${DASHBOARD_URL}/cod-orders/${id}`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId(ORDER_DETAIL_TEST_ID).waitFor();
  await page.getByTestId('order-detail-more-actions').click();
};

describe('exchange from the order page', () => {
  let browser: Browser;
  let page: Page;
  let delivered: PlacedOrder;

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    await setDisplayLanguage(setup, 'en');
    await addActiveMember(browser, setup, uniqueEmail('exchange'));
    const [placed] = await dispatchedOrders(setup, `Exchange courier ${runId}`, [`Salma ${runId}`]);
    delivered = placed as PlacedOrder;
    await parcelEnds(setup, delivered, 'deliver');
    await setup.context().close();
  }, 300_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    await setDisplayLanguage(cleanup, 'en');
    await removeAccountsNamed(cleanup, runId);
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'ar');
    // Only now: the account menu that holds the language is hidden on a phone.
    await page.setViewportSize(PHONE);
  });

  afterEach(async () => {
    await page.context().close();
  });

  it('lists the exchange disabled with its reason, and the form address says the same with a way back', async () => {
    await openMenu(page, delivered);
    const blocked = page.getByTestId('order-menu-blocked');
    await expect.poll(() => blocked.innerText()).toContain(UNSUPPORTED_AR);
    expect(await blocked.getAttribute('aria-disabled')).toBe('true');
    expect(await overflowsSideways(page)).toBe(false);
    await shoot(page, 'menu-ar-phone');

    await page.goto(`${DASHBOARD_URL}/cod-orders/create?exchange=${delivered.id}`, { waitUntil: 'domcontentloaded' });
    await page.getByText(UNSUPPORTED_AR).waitFor();
    await page.getByRole('link', { name: 'العودة إلى الطلب' }).waitFor();
    await shoot(page, 'blocked-ar-phone');
  });

  it('opens a return for goods that are coming back and links to it', async () => {
    await openMenu(page, delivered);
    await page.getByRole('menuitem', { name: 'سلع ستعود' }).click();
    const dialog = page.getByTestId('order-goods-back');
    await dialog.getByText('المبالغ المردودة لا تُتابَع بعد.').waitFor();
    const submit = dialog.getByRole('button', { name: 'فتح المرتجع' });
    await dialog.getByText('اختاروا ما الذي سيرجع.').waitFor();
    expect(await submit.isDisabled()).toBe(true);
    await dialog.locator('input').first().fill('1');
    expect(await overflowsSideways(page)).toBe(false);
    await shoot(page, 'goods-back-ar-phone');
    await submit.click();

    await dialog.getByRole('link', { name: 'عرض المرتجع' }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('returnId')).not.toBeNull();
  });
});
