import { ACCOUNT_MENU_TEST_ID } from '@cod/plugin-merchant-shell';
import type { Locator, Page } from 'playwright-core';
import { expect, vi } from 'vitest';
import { DASHBOARD_URL, SCREENSHOT_DIR } from '../dashboard-pages';
import { setDisplayLanguage } from '../dashboard-session';
import type { PlacedOrder } from '../dispatch-fixtures';
import type { DemoItem } from './exchange-fixtures';

export const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };
const PNG_MAX_BYTES = 300 * 1024;

export const orderUrl = ({ id }: PlacedOrder): string => `${DASHBOARD_URL}/cod-orders/${id}`;
export const formUrl = ({ id }: PlacedOrder): string => `${DASHBOARD_URL}/cod-orders/create?exchange=${id}`;

/** Opens the exchange form and says that the buyer paid for everything, in either language. */
export async function openForm(page: Page, order: PlacedOrder): Promise<Locator> {
  await page.goto(formUrl(order), { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /^(Yes, everything was paid|نعم، دُفع كل شيء)$/ }).click();
  const returned = page.getByTestId('order-form-exchange-returned');
  await returned.waitFor();
  return returned;
}

/** Takes `units` of `back` and drops it from what goes out; independent of the display language. */
export async function fill(page: Page, back: DemoItem, units: number): Promise<void> {
  const returned = page.getByTestId('order-form-exchange-returned').locator('li').filter({ hasText: back.title });
  for (let unit = 0; unit < units; unit += 1) await returned.getByRole('button').last().click();
  await page.locator('li').filter({ hasText: back.sku }).getByRole('button').last().click();
}

/** Opens a screen in Arabic then English and photographs it at desktop and phone width; ends in English. */
export async function shoot(page: Page, name: string, open: () => Promise<Locator>): Promise<void> {
  for (const language of ['ar', 'en'] as const) {
    // The account menu, which changes the language, is hidden on a phone.
    await page.setViewportSize(DESKTOP);
    await page.goto(`${DASHBOARD_URL}/cod-orders`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId(ACCOUNT_MENU_TEST_ID).waitFor();
    await setDisplayLanguage(page, language);
    for (const size of [DESKTOP, PHONE]) {
      await page.setViewportSize(size);
      // Opened at its size: a page redrawn for another width loses what was typed.
      const focus = await open();
      // The page may still redraw the element once its data is refreshed.
      await vi.waitFor(() => focus.filter({ visible: true }).first().scrollIntoViewIfNeeded(), { timeout: 10_000 });
      const wider = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(wider, `${name} ${language} ${String(size.width)} overflows`).toBeLessThanOrEqual(0);
      const png = await page.screenshot({
        animations: 'disabled',
        path: `${SCREENSHOT_DIR}/exchange-walk-${name}-${language}-${String(size.width)}.png`,
      });
      expect(png.byteLength).toBeLessThanOrEqual(PNG_MAX_BYTES);
    }
  }
  await page.setViewportSize(DESKTOP);
}

/** Opens `url` and waits for the element the picture is about. */
export const at = (page: Page, url: string, testId: string) => async (): Promise<Locator> => {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const focus = page.getByTestId(testId);
  await focus.first().waitFor();
  return focus;
};

/** Presses the submit button twice; answers the order placed and how many requests went out. */
export async function placeTwice(page: Page): Promise<{ order: PlacedOrder; requests: number }> {
  let requests = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/exchange')) requests += 1;
  });
  const answered = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().endsWith('/exchange'),
  );
  await page.getByTestId('order-form-submit').dblclick();
  const order = (await (await answered).json()) as PlacedOrder;
  await page.waitForURL(new RegExp(`/cod-orders/${order.id}$`));
  return { order, requests };
}
