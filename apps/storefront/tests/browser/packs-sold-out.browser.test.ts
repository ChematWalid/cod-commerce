import { formatMessage, type StorefrontMessageKey } from '@cod/shared';
import { type Browser, chromium, type Locator, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setStock, updateProduct } from './admin-api';
import { BUYER, fillForm, recordSignedQuotes, untilChosenMethodSigned, urlOf } from './cod-form';
import {
  choiceOf,
  hostOf,
  isAsWideAsTheScreen,
  NAME,
  openPack,
  type PackStore,
  PHONE,
  removePack,
  SCREENS,
  SETTLE_MS,
  type SoldPack,
  SUBMIT,
  TEST_MS,
  twoCapsAndAMug,
  variantIdOf,
} from './pack-kit';

const NEWS = { timeout: 30_000, interval: 1_000 };

const setRed = ({ session, cap }: SoldPack, units: number): Promise<void> =>
  setStock(session, variantIdOf(cap, 'Red'), units);

async function packOfCountedCaps(store: PackStore, red: number): Promise<SoldPack> {
  const sold = await twoCapsAndAMug(store);
  await updateProduct(sold.session, sold.cap.id, { settings: { allowOutOfStockOrders: false } });
  await setStock(sold.session, variantIdOf(sold.cap, 'Blue'), 0);
  await setRed(sold, red);
  return sold;
}

async function removeCountedPack(sold: SoldPack): Promise<void> {
  await setRed(sold, 0);
  await removePack(sold);
}

const pickerButton = (page: Page, { locale }: PackStore, label: StorefrontMessageKey): Locator =>
  page.locator('.variant-picker').getByRole('button', { name: formatMessage(locale, label), exact: true });

const orderButtons = (page: Page, store: PackStore): readonly Locator[] =>
  (['product.addToCart', 'checkout.buyNow'] as const).map((label) => pickerButton(page, store, label));

const isClosed = (button: Locator): Promise<boolean> =>
  button.evaluate((element) => (element as HTMLButtonElement).disabled);

async function cardOf(page: Page, store: PackStore, { pack }: SoldPack) {
  await page.goto(urlOf(hostOf(store), '/products'));
  const card = page.locator(`.product-card[data-product-id="${pack.id}"]`);
  return { listed: await card.count(), badges: await card.locator('.sold-out-badge').allTextContents() };
}

async function pageOf(page: Page, store: PackStore, sold: SoldPack) {
  await openPack(page, store, sold);
  return {
    badges: await page.locator('.variant-picker .sold-out-badge').allTextContents(),
    closed: await Promise.all(orderButtons(page, store).map(isClosed)),
  };
}

async function untilOnSale(page: Page, store: PackStore, sold: SoldPack): Promise<void> {
  await expect.poll(() => cardOf(page, store, sold), NEWS).toEqual({ listed: 1, badges: [] });
  await expect.poll(() => pageOf(page, store, sold), NEWS).toEqual({ badges: [], closed: [false, false] });
}

async function untilSoldOut(page: Page, store: PackStore, sold: SoldPack): Promise<void> {
  const badges = [formatMessage(store.locale, 'product.soldOut')];
  await expect.poll(() => cardOf(page, store, sold), NEWS).toEqual({ listed: 1, badges });
  await expect.poll(() => pageOf(page, store, sold), NEWS).toEqual({ badges, closed: [true, true] });
}

describe('a pack whose products run out', () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser.close();
  });

  it.each(SCREENS)(
    'needs two, one left: sold out on the page and the card, closed, its choices still readable: $locale, $size',
    async ({ viewport, ...store }) => {
      const sold = await packOfCountedCaps(store, 2);
      const page = await browser.newPage({ viewport });
      try {
        await untilOnSale(page, store, sold);

        await setRed(sold, 1);
        await untilSoldOut(page, store, sold);

        const choices = ['Red', 'Blue'].map((label) => choiceOf(page, label));
        expect(await Promise.all(choices.map((choice) => choice.isVisible()))).toEqual([true, true]);
        expect(await Promise.all(choices.map((choice) => choice.textContent()))).toEqual([
          'Red',
          `Blue ${formatMessage(store.locale, 'product.soldOut')}`,
        ]);
        expect(await isAsWideAsTheScreen(page)).toBe(true);
      } finally {
        await page.close();
        await removeCountedPack(sold);
      }
    },
    TEST_MS,
  );

  it.each(SCREENS)(
    'is on sale again on the page and the card soon after goods arrive: $locale, $size',
    async ({ viewport, ...store }) => {
      const sold = await packOfCountedCaps(store, 0);
      const page = await browser.newPage({ viewport });
      try {
        await untilSoldOut(page, store, sold);

        await setRed(sold, 5);
        await untilOnSale(page, store, sold);
        await choiceOf(page, 'Red').click();

        for (const button of orderButtons(page, store)) await expect.poll(() => button.isEnabled()).toBe(true);
      } finally {
        await page.close();
        await removeCountedPack(sold);
      }
    },
    TEST_MS,
  );

  it.each(SCREENS)(
    'shows the new name of a renamed colour on its cached page: $locale, $size',
    async ({ viewport, ...store }) => {
      const sold = await twoCapsAndAMug(store);
      const page = await browser.newPage({ viewport });
      const coloursShown = async (): Promise<string[]> => {
        await openPack(page, store, sold);
        return (await page.locator('.variant-picker .pack-choice').allTextContents()).sort();
      };
      try {
        await untilOnSale(page, store, sold);
        expect(await coloursShown()).toEqual(['Blue', 'Red']);

        await updateProduct(sold.session, sold.cap.id, {
          optionGroups: [{ name: 'Color', values: ['Crimson', 'Blue'] }],
        });

        await expect.poll(coloursShown, NEWS).toEqual(['Blue', 'Crimson']);
      } finally {
        await page.close();
        await removePack(sold);
      }
    },
    TEST_MS,
  );

  it.each(SCREENS)(
    'sold out while the form is filled is refused in words, and the typed name and phone are kept: $locale, $size',
    async ({ viewport, ...store }) => {
      const sold = await packOfCountedCaps(store, 2);
      const page = await browser.newPage({ viewport });
      try {
        await openPack(page, store, sold);
        await choiceOf(page, 'Red').click();
        const signed = recordSignedQuotes(page);
        await fillForm(page, store.locale);
        await untilChosenMethodSigned(page, signed);
        await setRed(sold, 0);

        await page.locator(SUBMIT).click();
        const refusal = page.locator('#cod-form[role="alert"]');
        await refusal.waitFor({ timeout: SETTLE_MS });
        const told = await refusal.textContent();
        await setRed(sold, 10);
        await pickerButton(page, store, 'product.increase').click();
        await page.locator(NAME).waitFor({ timeout: SETTLE_MS });

        expect(told).toContain(formatMessage(store.locale, 'checkout.lineProblem.sold-out'));
        expect([await page.inputValue(NAME), await page.inputValue(PHONE)]).toEqual([BUYER.name, BUYER.phone]);
      } finally {
        await page.close();
        await removeCountedPack(sold);
      }
    },
    TEST_MS,
  );
});
