import {
  BUSINESS_TIME_ZONE,
  type CarrierAccountDetails,
  CARRIER_ROUTES,
  dayOf,
  RETURN_ROUTES,
  type ReturnsPage,
  TRACKING_ROUTES,
  type TrackingDetail,
} from '@cod/shared';
import type { Browser, Page } from 'playwright-core';
import { expect, vi } from 'vitest';
import { carriersApi, connectCourier } from './carriers-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { setDisplayLanguage } from './dashboard-session';
import {
  type OrderedItems,
  type PlacedOrder,
  placeOrder,
  type PricedOrder,
  storeAndVariant,
} from './dispatch-fixtures';
import { addActiveMember, uniqueEmail } from './team-fixtures';

const ORIGIN = new URL(DASHBOARD_URL).origin;
/** A dispatch and a parcel's event are both handled by the worker. */
const WORKER_WAIT = { timeout: 60_000, interval: 1_000 };

const post = <T>(page: Page, path: string, body: unknown = {}): Promise<T> =>
  carriersApi<T>(page, `${ORIGIN}${path}`, 'POST', body);

interface BuyerOrder {
  readonly name: string;
  readonly items: OrderedItems;
}

/** One confirmed order per buyer, each handed to a Private Courier called `account`, whose parcels staff move by hand. */
export async function dispatchedOrders(
  browser: Browser,
  page: Page,
  account: string,
  buyers: readonly (string | BuyerOrder)[],
): Promise<PricedOrder[]> {
  await setDisplayLanguage(page, 'en');
  await addActiveMember(browser, page, uniqueEmail('courier'));
  await page.goto(`${DASHBOARD_URL}/delivery`, { waitUntil: 'domcontentloaded' });
  await connectCourier(page, account);
  const accounts = await carriersApi<CarrierAccountDetails[]>(page, `${ORIGIN}${CARRIER_ROUTES.accounts}`);
  const agentId = accounts.find(({ name }) => name === account)?.id ?? '';
  const store = await storeAndVariant(page, `${ORIGIN}/admin-api`);
  const orders: PricedOrder[] = [];
  for (const buyer of buyers) {
    const order = typeof buyer === 'string' ? { name: buyer } : buyer;
    orders.push(await placeOrder(page, ORIGIN, { ...store, ...order, confirm: true }));
  }
  await post(page, '/orders/dispatch', { ids: orders.map(({ id }) => id), agentId });
  return orders;
}

/** The courier hands the parcel over, or brings it back; asked until the dispatch has gone through. */
export async function parcelEnds(page: Page, { id }: PlacedOrder, end: 'deliver' | 'return'): Promise<void> {
  // `vi.waitFor`, not `expect.poll`: the setup runs in `beforeAll`, outside a test.
  await vi.waitFor(() => post(page, `/orders/${end}/${id}`), WORKER_WAIT);
}

export async function parcelIsLost(page: Page, { id }: PlacedOrder): Promise<void> {
  const body = { reason: 'The courier cannot find it', lostAt: dayOf(new Date(), BUSINESS_TIME_ZONE) };
  await vi.waitFor(() => post(page, TRACKING_ROUTES.lost.replace(':id', id), body), WORKER_WAIT);
}

export async function parcelWasDelivered(page: Page, { id }: PlacedOrder): Promise<void> {
  const { end } = await carriersApi<TrackingDetail>(page, `${ORIGIN}${TRACKING_ROUTES.parcel.replace(':id', id)}`);
  await post(page, TRACKING_ROUTES.correctEnd.replace(':id', id), { endId: end?.id, to: 'delivered' });
}

/** The id of the order's return, once it is there. */
export async function returnIdOf(page: Page, { orderNumber }: PlacedOrder): Promise<string> {
  const query = new URLSearchParams({ q: orderNumber, view: 'all' }).toString();
  const list = () => carriersApi<ReturnsPage>(page, `${ORIGIN}${RETURN_ROUTES.list}?${query}`);
  return vi.waitFor(async () => {
    const { items } = await list();
    expect(items).toHaveLength(1);
    return items[0]?.id ?? '';
  }, WORKER_WAIT);
}

/** Staff say the goods of a delivered order are coming back. */
export async function openAfterDelivery(page: Page, { id }: PlacedOrder): Promise<void> {
  const { items } = await carriersApi<{ items: { itemId: string; componentId: string | null; left: number }[] }>(
    page,
    `${ORIGIN}${RETURN_ROUTES.returnable.replace(':id', id)}`,
  );
  await post(page, RETURN_ROUTES.open.replace(':id', id), {
    items: items.map(({ itemId, componentId, left }) => ({ itemId, componentId, quantity: left })),
  });
}

/** Processes a return behind the page's back, as a colleague would. */
export async function processElsewhere(page: Page, returnId: string): Promise<void> {
  await post(page, RETURN_ROUTES.bulk, { ids: [returnId], outcome: 'restock' });
}

const ARABIC_INDIC_ZERO = 0x660;
const SHIFT = 8;

/**
 * Types `number` as a US scanner's keys arrive with an Arabic layout on: the same physical keys, Arabic-Indic digits.
 * Playwright's own keyboard cannot make `key` and `code` differ, so the events go through the DevTools protocol.
 */
export async function typeOnArabicLayout(page: Page, number: string): Promise<void> {
  const session = await page.context().newCDPSession(page);
  for (const character of number) {
    const isHash = character === '#';
    const key = isHash ? character : String.fromCharCode(ARABIC_INDIC_ZERO + Number(character));
    const pressed = { key, code: isHash ? 'Digit3' : `Digit${character}`, modifiers: isHash ? SHIFT : 0 };
    await session.send('Input.dispatchKeyEvent', { type: 'keyDown', text: key, ...pressed });
    await session.send('Input.dispatchKeyEvent', { type: 'keyUp', ...pressed });
  }
  await session.detach();
}

/** What the dashboard keeps of a session in `localStorage` (`@vendure/dashboard` storage-keys). */
const SESSION_KEYS = ['vendure-session-token', 'vendure-user-settings', 'vendure-selected-channel-token'];

/**
 * Gives the context of `page` the session `from` holds, as a sign-in in another tab does: its cookies, then the stored
 * entries, written by a second tab so that `page` gets real storage events. That tab loads no app, which would write
 * entries of its own.
 */
export async function takeOverSession(page: Page, from: Page): Promise<void> {
  const entries = await from.evaluate(
    (keys) => keys.map((key) => [key, localStorage.getItem(key)] as const),
    SESSION_KEYS,
  );
  await page.context().clearCookies();
  await page.context().addCookies(await from.context().cookies());
  const tab = await page.context().newPage();
  await tab.goto(`${ORIGIN}/health`);
  await tab.evaluate((held) => {
    for (const [key, value] of held) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
  }, entries);
  await tab.close();
}
