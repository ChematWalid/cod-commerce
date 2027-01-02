import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { placeOrder, storeAndVariant } from './dispatch-fixtures';
import { answerFor } from './packs-answers';

const ORIGIN = new URL(DASHBOARD_URL).origin;
const TYPED = 'Call before noon, second floor';
const REFUSED = { data: null, errors: [{ message: 'down', extensions: { code: 'INTERNAL_SERVER_ERROR' } }] };

describe('the edit form of an order', () => {
  let browser: Browser;
  let page: Page;
  let orderId = '';

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await browser.newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    const sold = await storeAndVariant(setup, `${ORIGIN}/admin-api`);
    const name = `Edited ${Date.now().toString(36)}`;
    orderId = (await placeOrder(setup, ORIGIN, { ...sold, name, confirm: false })).id;
    await setup.context().close();
  }, 120_000);

  afterAll(async () => {
    await browser.close();
  });

  beforeEach(async () => {
    page = await browser.newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
  });

  afterEach(async () => {
    await page.unrouteAll({ behavior: 'wait' });
    await page.context().close();
  });

  it('keeps what was typed when the order is read again in the background and that read fails', async () => {
    await page.goto(`${DASHBOARD_URL}/cod-orders/${orderId}/edit`, { waitUntil: 'domcontentloaded' });
    const note = page.getByRole('textbox', { name: /^Note/ });
    await note.fill(TYPED);
    await page.waitForLoadState('networkidle');
    let failedReads = 0;
    await answerFor(page, ['query OrderOpsOrderDetail('], () => {
      failedReads += 1;
      return REFUSED;
    });

    await page.context().setOffline(true);
    await page.context().setOffline(false);
    await expect.poll(() => failedReads).toBeGreaterThan(0);
    await page.waitForLoadState('networkidle');

    expect(await note.inputValue({ timeout: 5_000 })).toBe(TYPED);
  });
});
