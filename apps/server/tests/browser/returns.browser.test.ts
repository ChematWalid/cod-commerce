import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import type { PlacedOrder } from './dispatch-fixtures';
import { dispatchedOrders, openAfterDelivery, parcelEnds, processElsewhere, returnIdOf } from './returns-fixtures';
import { addActiveMember, uniqueEmail } from './team-fixtures';

const runId = Date.now().toString(36);
const RETURNS_URL = `${DASHBOARD_URL}/tracking/returns`;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };

const rows = (page: Page) => page.getByTestId('returns-row').filter({ visible: true });
const rowOf = (page: Page, { orderNumber }: PlacedOrder) => rows(page).filter({ hasText: orderNumber });
const dialog = (page: Page) => page.getByRole('dialog').first();
const shoot = (page: Page, name: string) => page.screenshot({ path: `${SCREENSHOT_DIR}/returns-${name}.png` });
const overflowsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

describe('returns', () => {
  let browser: Browser;
  let page: Page;
  let refused: PlacedOrder;
  let raced: PlacedOrder;
  let broughtBack: PlacedOrder;

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    await setDisplayLanguage(setup, 'en');
    await addActiveMember(browser, setup, uniqueEmail('returns'));
    const names = [`Amina ${runId}`, `Karim ${runId}`, `Lila ${runId}`];
    const placed = await dispatchedOrders(setup, `Courier ${runId}`, names);
    [refused, raced, broughtBack] = placed as [PlacedOrder, PlacedOrder, PlacedOrder];
    await parcelEnds(setup, refused, 'return');
    await parcelEnds(setup, raced, 'return');
    await parcelEnds(setup, broughtBack, 'deliver');
    await openAfterDelivery(setup, broughtBack);
    await returnIdOf(setup, refused);
    await returnIdOf(setup, raced);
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
    await form.getByRole('button', { name: 'Process return' }).click();

    await page.getByText('Return processed').first().waitFor();
    await expect.poll(() => rowOf(page, refused).count()).toBe(0);
    await page.getByRole('tab', { name: /Processed/ }).click();
    await rowOf(page, refused)
      .getByRole('button', { name: /See the result/ })
      .click();
    await expect.poll(() => dialog(page).innerText()).toContain("Didn't arrive 1");
  });

  it('closes the dialog and says why when somebody else processed the return first', async () => {
    await rowOf(page, raced)
      .getByRole('button', { name: /Process the return/ })
      .click();
    await dialog(page).getByRole('button', { name: 'Process return' }).waitFor();
    const returnId = new URL(page.url()).searchParams.get('returnId') ?? '';
    await processElsewhere(page, returnId);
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
    await setDisplayLanguage(page, 'en');
  });
});
