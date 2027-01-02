import { ACCOUNT_MENU_TEST_ID } from '@cod/plugin-merchant-shell';
import { CARRIER_ACCOUNT_ERROR_CODES } from '@cod/shared';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { carriersApi, removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import type { PlacedOrder, PricedOrder } from './dispatch-fixtures';
import { dispatchedOrders } from './returns-fixtures';

const runId = Date.now().toString(36);
const ACCOUNT = `Courier ${runId}`;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };
const shoot = (page: Page, name: string) =>
  page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/unheard-${name}.png` });

/** The same screen on a desktop and a phone. */
async function shootBoth(page: Page, name: string): Promise<void> {
  for (const [size, viewport] of Object.entries({ desktop: DESKTOP, phone: PHONE })) {
    await page.setViewportSize(viewport);
    await shoot(page, `${name}-${size}`);
  }
}

/** The server's rules have their own tests; no carrier of this stack refuses a login, so its answers are changed here. */
describe('a delivery agent that reports its parcels no more', () => {
  let browser: Browser;
  let page: Page;
  let order: PlacedOrder;

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    [order] = (await dispatchedOrders(browser, setup, ACCOUNT, [`Amina ${runId}`])) as [PricedOrder];
    const parcel = `${new URL(DASHBOARD_URL).origin}/orders/tracking/${order.id}`;
    await vi.waitFor(() => carriersApi(setup, parcel), { timeout: 60_000, interval: 1_000 });
    await setup.context().close();
  }, 180_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    await removeAccountsNamed(cleanup, runId);
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
  });

  afterEach(async () => {
    await page.unrouteAll({ behavior: 'wait' });
    await page.context().close();
  });

  it.each([
    {
      unheard: 'login-refused',
      language: 'en',
      move: 'deliver',
      button: 'Mark delivered',
      words: "refuses this account's login",
    },
    {
      unheard: 'login-refused',
      language: 'ar',
      move: 'deliver',
      button: 'تم التوصيل',
      words: 'ترفض بيانات دخول هذا الحساب',
    },
    {
      unheard: 'account-deleted',
      language: 'en',
      move: 'deliver',
      button: 'Mark delivered',
      words: 'This delivery agent was deleted',
    },
    {
      unheard: 'account-deleted',
      language: 'ar',
      move: 'return',
      button: 'تم الإرجاع',
      words: 'حُذف وكيل التوصيل هذا',
    },
    {
      unheard: 'parcel-gone',
      language: 'en',
      move: 'return',
      button: 'Mark returned',
      words: 'so we stopped asking about it',
    },
    {
      unheard: 'carrier-silent',
      language: 'en',
      move: 'deliver',
      button: 'Mark delivered',
      words: 'answered none of our requests for 15 days',
    },
    {
      unheard: 'carrier-silent',
      language: 'ar',
      move: 'return',
      button: 'تم الإرجاع',
      words: 'لم تُجب شركة التوصيل عن أي من طلباتنا منذ 15 يومًا',
    },
    { unheard: 'parcel-gone', language: 'ar', move: 'deliver', button: 'تم التوصيل', words: 'فتوقفنا عن السؤال عنه' },
  ] as const)('$unheard ($language): says why and what to check before $move', async (shown) => {
    const { unheard, language, move, button, words } = shown;
    // Arrange
    await setDisplayLanguage(page, language);
    await page.route(`**/orders/tracking/${order.id}`, async (route) => {
      const response = await route.fetch();
      const goneAt = unheard === 'parcel-gone' ? new Date().toISOString() : null;
      const silentDays = unheard === 'carrier-silent' ? 15 : null;
      const silenced = { unheard, silentDays, canUpdateStatus: false, carrierDeletedAt: goneAt };
      await route.fulfill({ response, json: { ...((await response.json()) as object), ...silenced } });
    });
    await page.goto(`${DASHBOARD_URL}/tracking?orderId=${order.id}`, { waitUntil: 'domcontentloaded' });
    const drawer = page.getByTestId('tracking-drawer');

    await drawer.getByRole('button', { name: button }).waitFor();
    if (unheard === 'parcel-gone') await shootBoth(page, `hint-${language}`);

    // Act
    await drawer.getByRole('button', { name: button }).click();

    // Assert
    const confirmation = page.getByRole('dialog').filter({ hasText: words });
    await confirmation.waitFor();
    await expect(confirmation.innerText()).resolves.toContain(order.orderNumber);
    await shootBoth(page, `${unheard}-${move}-${language}`);
  });

  it('is not deleted while its parcels are on the road, and says how many', async () => {
    // Arrange
    await setDisplayLanguage(page, 'en');
    await page.route('**/delivery/carriers/*', (route) =>
      route.request().method() === 'DELETE'
        ? route.fulfill({ status: 409, json: { code: CARRIER_ACCOUNT_ERROR_CODES.HAS_PARCELS, parcels: 3 } })
        : route.fallback(),
    );
    await page.goto(`${DASHBOARD_URL}/delivery`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId(ACCOUNT_MENU_TEST_ID).waitFor();

    // Act
    await page.getByRole('button', { name: `Actions for ${ACCOUNT}` }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Delete' }).click();

    // Assert
    await page.getByText('3 parcels sent with this delivery agent are still on the road').waitFor();
    await shoot(page, 'delete-en-desktop');
  });
});
