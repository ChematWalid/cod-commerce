import { formatMessage, STOREFRONT_RELAY_PATHS, type StorefrontLocale, type StorefrontPack } from '@cod/shared';
import type { Locator, Page } from 'playwright-core';
import { CART_STORAGE_KEY } from '../../src/client/cart-store';
import {
  type AdminSession,
  createProduct,
  deleteProduct,
  type MadeProduct,
  onStore,
  savePack,
  signIn,
} from './admin-api';
import { ADD_TO_CART, untilHydrated, urlOf } from './cod-form';

const DEMO_OWNER_EMAIL = 'owner@demo.example.test';
export const SETTLE_MS = 20_000;
export const TEST_MS = 120_000;
export const NAME = '#cod-form input[name="name"]';
export const PHONE = '#cod-form input[name="phone"]';
export const SUBMIT = '#cod-form button[type="submit"]';

export interface PackStore {
  readonly subdomain: string;
  readonly locale: StorefrontLocale;
}

const STORES: readonly PackStore[] = [
  { subdomain: 'demo', locale: 'ar' },
  { subdomain: 'demo2', locale: 'en' },
];
const SIZES = [
  { size: 'phone', viewport: { width: 375, height: 812 } },
  { size: 'desktop', viewport: { width: 1280, height: 900 } },
] as const;
export const SCREENS = STORES.flatMap((store) => SIZES.map((size) => ({ ...store, ...size })));

export const isAsWideAsTheScreen = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

export const hostOf = ({ subdomain }: PackStore): string => `${subdomain}.localhost`;

export interface SoldPack {
  readonly session: AdminSession;
  readonly pack: MadeProduct;
  readonly cap: MadeProduct;
  readonly mug: MadeProduct;
}

export async function merchantOf({ subdomain }: PackStore): Promise<AdminSession> {
  const password = process.env['DEMO_OWNER_PASSWORD'];
  if (password === undefined) throw new Error('DEMO_OWNER_PASSWORD is not set: the packs are made with it');
  return (await onStore(await signIn(DEMO_OWNER_EMAIL, password), subdomain)).session;
}

export async function twoCapsAndAMug(store: PackStore): Promise<SoldPack> {
  const session = await merchantOf(store);
  const optionGroups = [{ name: 'Color', values: ['Red', 'Blue'] }];
  const cap = await createProduct(session, { title: 'Pack cap', price: 900, optionGroups });
  const mug = await createProduct(session, { title: 'Pack mug', price: 700 });
  const pack = await createProduct(session, { title: 'Summer pack', price: 2_400, type: 'pack' });
  await savePack(session, pack.id, [
    { productId: cap.id, quantity: 2 },
    { productId: mug.id, quantity: 1 },
  ]);
  return { session, pack, cap, mug };
}

export async function removePack({ session, pack, cap, mug }: SoldPack): Promise<void> {
  for (const { id } of [pack, cap, mug]) await deleteProduct(session, id);
}

export function variantIdOf({ variants }: MadeProduct, value?: string): string {
  const variant = variants.find(({ optionValues }) => optionValues[0] === value);
  if (variant === undefined) throw new Error(`no variant ${value ?? 'without options'}`);
  return variant.id;
}

export async function openPack(page: Page, store: PackStore, { pack }: SoldPack): Promise<void> {
  await page.goto(urlOf(hostOf(store), `/product/${encodeURIComponent(pack.slug)}`));
  await untilHydrated(page, ADD_TO_CART);
}

export const choiceOf = (within: Page | Locator, label: string): Locator =>
  within.locator('.pack-choice', { hasText: label });

export const stepOf = (
  within: Page | Locator,
  { locale }: PackStore,
  step: 'pack.oneMore' | 'pack.oneFewer',
  label: string,
): Locator => within.getByRole('button', { name: formatMessage(locale, step, { choice: `\u2068${label}\u2069` }) });

export async function storeOldCart(page: Page, store: PackStore, { pack }: SoldPack): Promise<void> {
  await page.goto(urlOf(hostOf(store), '/'));
  await page.evaluate(
    ([key, text]) => {
      window.localStorage.setItem(key, text);
    },
    [CART_STORAGE_KEY, JSON.stringify([{ variantId: variantIdOf(pack), quantity: 1 }])] as const,
  );
}

export async function sellOut(page: Page, label: string): Promise<void> {
  await page.route(`**${STOREFRONT_RELAY_PATHS.pack}/*`, async (route) => {
    const response = await route.fetch();
    const { positions } = (await response.json()) as StorefrontPack;
    const json: StorefrontPack = {
      positions: positions.map((position) => ({
        ...position,
        choices: position.choices.map((choice) =>
          choice.label === label ? { ...choice, soldOut: true, orderable: false } : choice,
        ),
      })),
    };
    await route.fulfill({ response, json });
  });
}

export async function contentsOrdered(page: Page): Promise<unknown> {
  const sent = page.waitForRequest(
    (request) => request.url().endsWith(STOREFRONT_RELAY_PATHS.orders) && request.method() === 'POST',
    { timeout: SETTLE_MS },
  );
  await page.locator(SUBMIT).press('Enter');
  const { orderItems } = (await sent).postDataJSON() as { orderItems: { contents?: unknown }[] };
  return orderItems.map(({ contents }) => contents);
}
