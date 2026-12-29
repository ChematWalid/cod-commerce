import { formatMessage, STOREFRONT_RELAY_PATHS } from '@cod/shared';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { savePack, updateProduct } from './admin-api';
import { ADD_TO_CART, BUYER, fillForm, hasFocus, recordSignedQuotes, untilChosenMethodSigned, urlOf } from './cod-form';
import {
  choiceOf,
  contentsOrdered,
  hostOf,
  openPack,
  type PackStore,
  sellOut,
  SETTLE_MS,
  stepOf,
  storeOldCart,
  twoCapsAndAMug,
  variantIdOf,
} from './pack-kit';

const STORES: readonly PackStore[] = [
  { subdomain: 'demo', locale: 'ar' },
  { subdomain: 'demo2', locale: 'en' },
];
const SIZES = [
  { size: 'phone', viewport: { width: 375, height: 812 } },
  { size: 'desktop', viewport: { width: 1280, height: 900 } },
] as const;
const SCREENS = STORES.flatMap((store) => SIZES.map((size) => ({ ...store, ...size })));
const TEST_MS = 120_000;
const NAME = '#cod-form input[name="name"]';
const PHONE = '#cod-form input[name="phone"]';
const SUBMIT = '#cod-form button[type="submit"]';
const PRODUCT_PACK = '.variant-picker .pack';

const withUnits = (units: readonly (readonly [string, number])[]) =>
  units
    .map(([variantId, quantity]) => ({ variantId, quantity }))
    .sort((left, right) => Number(left.variantId) - Number(right.variantId));

const pressed = (page: Page, label: string) => choiceOf(page, label).first().getAttribute('aria-pressed');

const isAsWideAsTheScreen = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

describe('a pack in the storefront', () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser.close();
  });

  it.each(SCREENS)(
    'is chosen, added and ordered with the keyboard alone: $locale, $size',
    async ({ viewport, ...store }) => {
      const sold = await twoCapsAndAMug(store);
      const page = await browser.newPage({ viewport });
      try {
        await openPack(page, store, sold);
        await page.locator(ADD_TO_CART).press('Enter');
        await expect.poll(() => hasFocus(page, '.pack-choice')).toBe(true);
        const asked = await page.locator('.variant-picker .pack-missing').textContent();

        await page.keyboard.press('Space');
        const both = await page.locator('.pack-progress').textContent();
        await stepOf(page, store, 'pack.oneFewer', 'Red').press('Enter');
        const one = await page.locator('.pack-progress').textContent();
        await stepOf(page, store, 'pack.oneMore', 'Blue').press('Enter');
        const fits = await isAsWideAsTheScreen(page);
        await page.locator(ADD_TO_CART).press('Enter');
        await page.goto(urlOf(hostOf(store), '/checkout'));
        const line = await page.locator('.cart-line .packed').textContent();
        const signed = recordSignedQuotes(page);
        await fillForm(page, store.locale);
        await untilChosenMethodSigned(page, signed);
        const contents = await contentsOrdered(page);
        await page.waitForURL(/\/success$/, { timeout: SETTLE_MS });

        expect(asked).toContain('Pack cap');
        expect(both).toBe(formatMessage(store.locale, 'pack.allChosen', { total: 2 }));
        expect(one).toBe(formatMessage(store.locale, 'pack.chosen', { chosen: 1, total: 2 }));
        expect(fits).toBe(true);
        expect(line).toContain('Red');
        expect(line).toContain('Blue');
        expect(contents).toEqual([
          withUnits([
            [variantIdOf(sold.cap, 'Red'), 1],
            [variantIdOf(sold.cap, 'Blue'), 1],
            [variantIdOf(sold.mug), 1],
          ]),
        ]);
      } finally {
        await page.close();
      }
    },
    TEST_MS,
  );

  it.each(SCREENS)(
    'changed while the form is filled shows the new pack and keeps what was typed: $locale, $size',
    async ({ viewport, ...store }) => {
      const sold = await twoCapsAndAMug(store);
      const page = await browser.newPage({ viewport });
      try {
        await openPack(page, store, sold);
        await choiceOf(page, 'Red').click();
        const signed = recordSignedQuotes(page);
        await fillForm(page, store.locale);
        await untilChosenMethodSigned(page, signed);
        await savePack(sold.session, sold.pack.id, [
          { productId: sold.cap.id, quantity: 3 },
          { productId: sold.mug.id, quantity: 2 },
        ]);

        await page.locator('.variant-picker > .quantity button').last().click();
        await page.locator(`${PRODUCT_PACK} [role="alert"]`).waitFor({ timeout: SETTLE_MS });
        const told = await page.locator(`${PRODUCT_PACK} [role="alert"]`).textContent();
        const typed = [await page.inputValue(NAME), await page.inputValue(PHONE)];
        const kept = await page.locator('.pack-progress').textContent();
        const signedAgain = recordSignedQuotes(page);
        await stepOf(page, store, 'pack.oneMore', 'Blue').click();
        await untilChosenMethodSigned(page, signedAgain);
        const contents = await contentsOrdered(page);
        await page.waitForURL(/\/success$/, { timeout: SETTLE_MS });

        expect(told).toBe(formatMessage(store.locale, 'pack.changed'));
        expect(typed).toEqual([BUYER.name, BUYER.phone]);
        expect(kept).toBe(formatMessage(store.locale, 'pack.chosen', { chosen: 2, total: 3 }));
        expect(contents).toEqual([
          withUnits([
            [variantIdOf(sold.cap, 'Red'), 2],
            [variantIdOf(sold.cap, 'Blue'), 1],
            [variantIdOf(sold.mug), 2],
          ]),
        ]);
      } finally {
        await page.close();
      }
    },
    TEST_MS,
  );

  it.each(SCREENS)(
    'kept from an old cart is chosen again on its line, a sold-out colour aside: $locale, $size',
    async ({ viewport, ...store }) => {
      const sold = await twoCapsAndAMug(store);
      const page = await browser.newPage({ viewport });
      try {
        await storeOldCart(page, store, sold);
        await sellOut(page, 'Blue');
        await page.goto(urlOf(hostOf(store), '/cart'));
        await choiceOf(page, 'Blue').waitFor({ timeout: SETTLE_MS });
        const reason = await page.locator('.cart-line-info .checkout-notice').textContent();

        await choiceOf(page, 'Blue').press('Enter');
        const afterSoldOut = await pressed(page, 'Blue');
        const soldOutName = await choiceOf(page, 'Blue').textContent();
        const isAnnouncedOff = await choiceOf(page, 'Blue').getAttribute('aria-disabled');
        await choiceOf(page, 'Red').press('Enter');
        await page.locator('.pack-again > .button').press('Enter');
        await expect.poll(() => hasFocus(page, '.cart-line-info')).toBe(true);
        await page.locator('.cart-page > a.button:not([aria-disabled])').waitFor({ timeout: SETTLE_MS });
        await page.locator('.pack-again').waitFor({ state: 'detached', timeout: SETTLE_MS });

        expect(reason).toBe(formatMessage(store.locale, 'checkout.lineProblem.choice-needed'));
        expect(afterSoldOut).toBe('false');
        expect(isAnnouncedOff).toBe('true');
        expect(soldOutName).toContain(formatMessage(store.locale, 'product.soldOut'));
        expect(await page.locator('.cart-line .packed').textContent()).toContain('Red');
      } finally {
        await page.close();
      }
    },
    TEST_MS,
  );

  it.each(SCREENS)(
    'with one mug more tells it by the confirm button until the buyer orders it: $locale, $size',
    async ({ viewport, ...store }) => {
      const sold = await twoCapsAndAMug(store);
      const page = await browser.newPage({ viewport });
      try {
        await openPack(page, store, sold);
        await choiceOf(page, 'Red').click();
        const signed = recordSignedQuotes(page);
        await fillForm(page, store.locale);
        await untilChosenMethodSigned(page, signed);
        await savePack(sold.session, sold.pack.id, [
          { productId: sold.cap.id, quantity: 2 },
          { productId: sold.mug.id, quantity: 2 },
        ]);

        const refused = page.waitForResponse((response) => response.url().endsWith(STOREFRONT_RELAY_PATHS.orders));
        const signedAgain = recordSignedQuotes(page);
        await page.locator(SUBMIT).click();
        const status = (await refused).status();
        await untilChosenMethodSigned(page, signedAgain);
        const told = page.locator(`${SUBMIT}[aria-describedby]`);
        await told.waitFor({ timeout: SETTLE_MS });
        const noticeId = (await told.getAttribute('aria-describedby')) ?? '';
        const notice = page.locator(`[id="${noticeId}"]`);
        const text = await notice.textContent();
        const isOnScreen = await notice.evaluate((element) => {
          const { top, bottom } = element.getBoundingClientRect();
          return top >= 0 && bottom <= window.innerHeight;
        });
        const contents = await contentsOrdered(page);
        await page.waitForURL(/\/success$/, { timeout: SETTLE_MS });

        expect(status).toBe(409);
        expect(text).toBe(formatMessage(store.locale, 'pack.changed'));
        expect(isOnScreen).toBe(true);
        expect(contents).toEqual([
          withUnits([
            [variantIdOf(sold.cap, 'Red'), 2],
            [variantIdOf(sold.mug), 2],
          ]),
        ]);
      } finally {
        await page.close();
      }
    },
    TEST_MS,
  );

  it.each(SCREENS)(
    'is chosen again inside the checkout form, which keeps the name and phone: $locale, $size',
    async ({ viewport, ...store }) => {
      const sold = await twoCapsAndAMug(store);
      const page = await browser.newPage({ viewport });
      try {
        await storeOldCart(page, store, sold);
        await page.goto(urlOf(hostOf(store), '/checkout'));
        await page.locator('#cod-form .pack-again').waitFor({ timeout: SETTLE_MS });
        await fillForm(page, store.locale);

        await page.locator(SUBMIT).press('Enter');
        await expect.poll(() => hasFocus(page, '#cod-form .pack-choice')).toBe(true);
        await page.keyboard.press('Enter');
        const signed = recordSignedQuotes(page);
        await page.locator('#cod-form .pack-again > .button').press('Enter');
        const isOnConfirm = await hasFocus(page, SUBMIT);
        await untilChosenMethodSigned(page, signed);
        const typed = [await page.inputValue(NAME), await page.inputValue(PHONE)];
        await contentsOrdered(page);
        await page.waitForURL(/\/success$/, { timeout: SETTLE_MS });

        expect(isOnConfirm).toBe(true);
        expect(typed).toEqual([BUYER.name, BUYER.phone]);
      } finally {
        await page.close();
      }
    },
    TEST_MS,
  );

  it.each(SCREENS)(
    'that cannot be packed says so and cannot be ordered: $locale, $size',
    async ({ viewport, ...store }) => {
      const sold = await twoCapsAndAMug(store);
      await updateProduct(sold.session, sold.mug.id, { status: 'draft' });
      const page = await browser.newPage({ viewport });
      try {
        await openPack(page, store, sold);

        expect(await page.locator(PRODUCT_PACK).textContent()).toContain(
          formatMessage(store.locale, 'checkout.lineProblem.not-available'),
        );
        expect(await page.locator('.pack-choice').count()).toBe(0);
        expect(await page.locator(ADD_TO_CART).isDisabled()).toBe(true);
        expect(await page.locator('.variant-picker .buy-now').isDisabled()).toBe(true);
      } finally {
        await page.close();
      }
    },
    TEST_MS,
  );
});
