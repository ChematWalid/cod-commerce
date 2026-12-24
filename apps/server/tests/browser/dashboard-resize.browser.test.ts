import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { type PlacedOrder, placeOrder, storeAndVariant } from './dispatch-fixtures';

const ORIGIN = new URL(DASHBOARD_URL).origin;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };

/** Turns the phone and back: both sides of the dashboard's breakpoint, with a frame drawn on each. */
async function crossBreakpoint(page: Page): Promise<void> {
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
}

describe('crossing the phone width keeps the page', () => {
  let browser: Browser;
  let page: Page;
  let order: PlacedOrder;

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    const store = await storeAndVariant(setup, `${ORIGIN}/admin-api`);
    order = await placeOrder(setup, ORIGIN, { ...store, name: 'Resize Buyer', confirm: true });
    await setup.context().close();
  }, 180_000);

  afterAll(async () => {
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
  });

  afterEach(async () => {
    await page.context().close();
  });

  it('keeps what was typed in the order form (#664)', async () => {
    await page.goto(`${DASHBOARD_URL}/cod-orders/create`, { waitUntil: 'domcontentloaded' });
    const name = page.getByLabel('Full name');
    await name.fill('Typed before turning');

    await crossBreakpoint(page);

    await expect.poll(() => name.inputValue()).toBe('Typed before turning');
  });

  it('keeps the selection and the open dialog of the orders list (#624)', async () => {
    await page.goto(`${DASHBOARD_URL}/cod-orders?tab=all`, { waitUntil: 'domcontentloaded' });
    const tick = page.getByRole('checkbox', { name: `Select order ${order.orderNumber}` });
    await tick.click();
    await page.getByRole('button', { name: 'Dispatch', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();

    await crossBreakpoint(page);

    await expect.poll(() => dialog.isVisible()).toBe(true);
    // The open dialog hides the list from the accessibility tree, so the tick is read from the DOM.
    await expect
      .poll(() => page.locator(`[aria-label="Select order ${order.orderNumber}"]`).first().getAttribute('aria-checked'))
      .toBe('true');
  });
});
