import type { Browser, Page } from 'playwright-core';
import { expect, vi } from 'vitest';
import { carriersApi } from '../carriers-fixtures';
import { DASHBOARD_URL } from '../dashboard-pages';
import { loginAsSuperadmin } from '../dashboard-session';

const ADMIN_API = `${new URL(DASHBOARD_URL).origin}/admin-api`;
const CHANNEL_KEY = 'vendure-selected-channel-token';

/**
 * The platform superadmin on the store `owner` has selected: only they move an order by hand, through Vendure's own
 * mutation, as when a status is corrected against what the carrier says (R18).
 */
export async function superadminOnStoreOf(browser: Browser, owner: Page): Promise<Page> {
  const token = await owner.evaluate((key) => localStorage.getItem(key) ?? '', CHANNEL_KEY);
  const page = await (await browser.newContext()).newPage();
  await loginAsSuperadmin(page, DASHBOARD_URL);
  await page.evaluate(
    ([key, value]) => {
      localStorage.setItem(key, value);
    },
    [CHANNEL_KEY, token] as const,
  );
  return page;
}

/** The ids, Vendure's own, of the store's orders that are on their way. */
export async function shippedIds(admin: Page): Promise<string[]> {
  const query = '{ orders(options: { take: 100, filter: { state: { eq: "Shipped" } } }) { items { id } } }';
  const answer = await carriersApi<{ data: { orders: { items: { id: string }[] } } }>(admin, ADMIN_API, 'POST', {
    query,
  });
  return answer.data.orders.items.map(({ id }) => id);
}

/** Moves the one order that started on its way since `before` to Returned, while its parcel still travels. */
export async function returnByHand(admin: Page, before: readonly string[]): Promise<void> {
  // `vi.waitFor`: the worker moves a dispatched order.
  const id = await vi.waitFor(
    async () => {
      const fresh = (await shippedIds(admin)).filter((shipped) => !before.includes(shipped));
      expect(fresh).toHaveLength(1);
      return fresh[0] ?? '';
    },
    { timeout: 60_000, interval: 1_000 },
  );
  const query = `mutation { transitionOrderToState(id: "${id}", state: "Returned") { ... on Order { state } } }`;
  const answer = await carriersApi<{ data?: { transitionOrderToState?: { state?: string } } }>(
    admin,
    ADMIN_API,
    'POST',
    { query },
  );
  expect(answer.data?.transitionOrderToState?.state, JSON.stringify(answer)).toBe('Returned');
}
