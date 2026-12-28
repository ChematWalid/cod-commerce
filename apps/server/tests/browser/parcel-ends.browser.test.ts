import { TRACKING_ERROR_CODES } from '@cod/shared';
import { type Browser, chromium, type Locator, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { carriersApi, removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import type { PlacedOrder } from './dispatch-fixtures';
import { dispatchedOrders } from './returns-fixtures';

const runId = Date.now().toString(36);
const ACCOUNT = `Ends ${runId}`;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };
const RETURNS = [{ id: '9007199254740897', kind: 'undelivered', restock: 3, damaged: 1, missing: 0 }];

async function shootBoth(page: Page, name: string): Promise<void> {
  for (const [size, viewport] of Object.entries({ desktop: DESKTOP, phone: PHONE })) {
    await page.setViewportSize(viewport);
    await page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/parcel-ends-${name}-${size}.png` });
  }
}

const WORDS = {
  en: {
    ...{ lost: 'Mark lost', reason: 'What happened to it?', correct: 'Correct how it ended', what: 'What happened' },
    ...{ moving: 'Still on its way', delivered: 'It was delivered', save: 'Save the correction' },
    ...{ undo: '3 off the shelf, 1 off damaged', agree: 'Undo the returns and save', history: 'History' },
  },
  ar: {
    ...{ lost: 'تسجيل كمفقود', reason: 'ماذا حدث له؟', correct: 'تصحيح النهاية', what: 'ما الذي حدث' },
    ...{ moving: 'ما زال في الطريق', delivered: 'تم توصيله', save: 'حفظ التصحيح' },
    ...{ undo: '3 من الرف، 1 من التالف', agree: 'إلغاء المرتجعات والحفظ', history: 'السجل' },
  },
} as const;

describe('how a parcel ended', () => {
  let browser: Browser;
  let page: Page;
  const orders: Partial<Record<'en' | 'ar', PlacedOrder>> = {};

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    const placed = await dispatchedOrders(setup, ACCOUNT, [`Lina ${runId}`, `Karim ${runId}`]);
    [orders.en, orders.ar] = placed;
    for (const { id } of placed) {
      const parcel = `${new URL(DASHBOARD_URL).origin}/orders/tracking/${id}`;
      await vi.waitFor(() => carriersApi(setup, parcel), { timeout: 60_000, interval: 1_000 });
    }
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
    await page.context().close();
  });

  const opened = async (language: 'en' | 'ar'): Promise<Locator> => {
    await setDisplayLanguage(page, language);
    const id = orders[language]?.id ?? '';
    await page.goto(`${DASHBOARD_URL}/tracking?orderId=${id}`, { waitUntil: 'domcontentloaded' });
    return page.getByTestId('tracking-drawer');
  };
  const choose = async (dialog: Locator, language: 'en' | 'ar', option: string) => {
    await dialog.getByLabel(WORDS[language].what).click();
    await page.getByRole('option', { name: option }).click();
  };

  it.each(['en', 'ar'] as const)(
    'asks before marking lost, says what happened and corrects it (%s)',
    async (language) => {
      const words = WORDS[language];
      const drawer = await opened(language);

      await drawer.getByRole('button', { name: words.lost }).click();
      const lost = page.getByTestId('tracking-mark-lost');
      await lost.getByRole('button', { name: /Mark lost|تأكيد الفقدان/ }).click();
      await lost.getByRole('alert').waitFor();
      await shootBoth(page, `lost-ask-${language}`);
      await lost.getByLabel(words.reason).fill('The van was robbed');
      await lost.getByRole('button', { name: /Mark lost|تأكيد الفقدان/ }).click();
      await drawer.getByText('The van was robbed').waitFor();
      await lost.waitFor({ state: 'detached' });
      await shootBoth(page, `lost-${language}`);

      await drawer.getByRole('button', { name: words.correct }).click();
      const correct = page.getByTestId('tracking-correct-end');
      await choose(correct, language, words.moving);
      await shootBoth(page, `correct-ask-${language}`);
      await correct.getByRole('button', { name: words.save }).click();
      await correct.waitFor({ state: 'detached' });
      await drawer.getByRole('button', { name: words.lost }).waitFor();
      await drawer.getByRole('tab', { name: words.history }).click();
      await drawer.getByRole('listitem').filter({ hasText: words.moving }).first().waitFor();
      await shootBoth(page, `corrected-${language}`);

      expect(await drawer.getByText('The van was robbed').count()).toBe(0);
    },
  );

  it.each(['en', 'ar'] as const)(
    'lists what a processed return would undo, and names it once agreed (%s)',
    async (language) => {
      const words = WORDS[language];
      const id = orders[language]?.id ?? '';
      const sent: unknown[] = [];
      await page.route(`**/orders/tracking/${id}`, async (route) => {
        const response = await route.fetch();
        const end = {
          ...{ id: '6', end: 'returned', endedAt: new Date().toISOString(), source: 'carrier', reason: null },
          ...{ isDisputed: true, correction: 'free', mayBeLost: true },
        };
        await route.fulfill({ response, json: { ...((await response.json()) as object), end } });
      });
      await page.route(`**/orders/tracking/${id}/correct-end`, async (route) => {
        sent.push(route.request().postDataJSON());
        const json = { code: TRACKING_ERROR_CODES.RETURNS_CONTRADICTED, returns: RETURNS, mayReverse: true };
        await route.fulfill({ status: 409, json });
      });
      const drawer = await opened(language);
      await drawer.getByTestId('tracking-disputed').waitFor();
      await shootBoth(page, `disputed-${language}`);

      await drawer.getByRole('button', { name: words.correct }).click();
      const correct = page.getByTestId('tracking-correct-end');
      await choose(correct, language, words.delivered);
      await correct.getByRole('button', { name: words.save }).click();
      await correct.getByText(words.undo).waitFor();
      await shootBoth(page, `undo-${language}`);
      await correct.getByRole('button', { name: words.agree }).click();

      await vi.waitFor(() => {
        expect(sent).toEqual([
          { endId: '6', to: 'delivered' },
          { endId: '6', to: 'delivered', reverseReturnIds: [RETURNS[0]?.id] },
        ]);
      });
    },
  );
});
