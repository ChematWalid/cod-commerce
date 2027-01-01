import { randomUUID } from 'node:crypto';
import {
  ACCEPTANCE_ERROR_CODES,
  type AcceptanceForm,
  type AcceptanceQuote,
  type CarrierAccountDetails,
  CARRIER_ROUTES,
  type ExchangeableItem,
  IDEMPOTENCY_KEY_HEADER,
  ORDER_PLACEMENT_CODES,
  RETURN_ERROR_CODES as C,
  type RecordedAcceptance,
  type ReturnableOrderView,
} from '@cod/shared';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, it, vi } from 'vitest';
import { carriersApi, removeAccountsNamed } from '../carriers-fixtures';
import { DASHBOARD_URL } from '../dashboard-pages';
import { loginAsDemoOwner, loginAsOwner } from '../dashboard-session';
import { type PlacedOrder, placeOrder, storeAndVariant } from '../dispatch-fixtures';
import { parcelEnds } from '../returns-fixtures';
import { SECOND_BUSINESS_OWNER_EMAIL } from '../store-switcher-fixtures';
import { apiRecorder } from './api-recorder';
import { type Delivered, deliveredOrders } from './exchange-fixtures';

const runId = `api${Date.now().toString(36)}`;
const ACCOUNT = `Recorder ${runId}`;
const ORIGIN = new URL(DASHBOARD_URL).origin;
const TIMEOUT = 180_000;
const WORKER_WAIT = { timeout: 60_000, interval: 2_000 };

/** A transcript of every returns and exchange route of the live server, for `docs/evidence/P5.S3/api`. */
describe('the returns API, recorded', () => {
  const api = apiRecorder();
  let browser: Browser;
  let page: Page;
  let shop: Delivered;
  /** The return left processed, which another business asks for. */
  let processed = '';

  const newPage = async (): Promise<Page> => (await browser.newContext()).newPage();

  beforeAll(async () => {
    browser = await chromium.launch();
    page = await newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    shop = await deliveredOrders(page, ACCOUNT);
  }, 300_000);

  afterAll(async () => {
    await removeAccountsNamed(page, runId);
    await browser.close();
  });

  /** One unit of the delivered order `id` that is the variant `variantId`. */
  const unitOf = async (id: string, variantId: string): Promise<{ itemId: string; quantity: number }> => {
    const view = await api.call<ReturnableOrderView>(page, {
      route: 'returnable',
      title: 'What can still come back of a delivered order',
      id,
      status: 200,
    });
    const line = view.items.find((item) => item.variantId === variantId);
    return { itemId: line?.itemId ?? '', quantity: 1 };
  };

  const open = async (item: { itemId: string; quantity: number }, title: string): Promise<string> => {
    const sent = { route: 'open', title, id: shop.first.id, body: { items: [item] }, status: 201 } as const;
    return (await api.call<{ id: string }>(page, sent)).id;
  };

  const counted = () => ({ products: [{ variantId: shop.tee.variantId, totalQuantity: 1, damageQuantity: 0 }] });

  it(
    'records what a buyer kept, and takes it back',
    async () => {
      const id = shop.first.id;
      const form = await api.call<AcceptanceForm>(page, {
        ...{ route: 'acceptance', title: 'What the buyer kept, before anybody says', id, status: 200 },
      });
      const kept = form.units.map(({ itemId, componentId, ordered }) => ({ itemId, componentId, quantity: ordered }));
      kept.splice(0, 1, ...kept.slice(0, 1).map((unit) => ({ ...unit, quantity: unit.quantity - 1 })));
      const quoted = { route: 'acceptanceQuote', title: 'What the kept units come to', id, body: { kept } } as const;
      const { expected: cash } = await api.call<AcceptanceQuote>(page, { ...quoted, status: 200 });
      const put = { route: 'acceptance', method: 'PUT', id, body: { kept, cash, seen: form.version } } as const;
      const recorded = { ...put, title: 'One unit refused at the door', status: 200 };
      const { version: seen } = await api.call<RecordedAcceptance>(page, recorded);
      const undone = { route: 'acceptanceUndo', title: 'The buyer took everything', id } as const;
      await api.call(page, { ...undone, body: { seen, reason: 'Counted again' }, status: 200 });
      const late = { ...put, title: 'The first request again, too late', status: 409 };
      await api.call(page, { ...late, code: ACCEPTANCE_ERROR_CODES.CHANGED });
    },
    TIMEOUT,
  );

  it(
    'opens, reads, cancels and processes returns',
    async () => {
      const tee = await unitOf(shop.first.id, shop.tee.variantId);
      const mistake = await open(tee, 'A return opened by mistake');
      await api.call(page, { route: 'cancel', title: 'Cancelled', id: mistake, body: {}, status: 200 });
      processed = await open(tee, 'A return of one unit');

      const number = encodeURIComponent(shop.first.orderNumber);
      const list = { route: 'list', title: 'The returns of one order', query: `?q=${number}&view=all` } as const;
      await api.call(page, { ...list, status: 200 });
      await api.call(page, { route: 'counts', title: 'The counts of the views', status: 200 });
      await api.call(page, { route: 'scan', title: 'A scanned order number', query: `?code=${number}`, status: 200 });
      await api.call(page, { route: 'one', title: 'One return', id: processed, status: 200 });
      const waiting = `?code=${encodeURIComponent(shop.second.orderNumber)}`;
      const nothing = { route: 'scan', title: 'Nothing waiting', query: waiting, status: 409 } as const;
      await api.call(page, { ...nothing, code: C.NOTHING_WAITING });

      const arrived = { route: 'process', id: processed, body: counted() } as const;
      await api.call(page, { ...arrived, title: 'What arrived', status: 200 });
      await api.call(page, { ...arrived, title: 'Already processed', status: 409, code: C.ALREADY_PROCESSED });
      const chosen = { variantId: shop.tee.variantId, first: 'paid' };
      const choose = { route: 'arrivedFirst', method: 'PUT', id: processed, body: chosen, status: 409 } as const;
      const title = 'Everything arrived: nothing to choose';
      await api.call(page, { ...choose, title, code: C.NOTHING_TO_CHOOSE });

      const bottle = await unitOf(shop.first.id, shop.bottle.variantId);
      const ids = [await open(bottle, 'Another return of the same order')];
      await api.call(page, { route: 'bulk', title: 'In bulk', body: { ids, outcome: 'restock' }, status: 200 });
    },
    TIMEOUT,
  );

  it(
    'answers another business with nothing found',
    async () => {
      const other = await newPage();
      await loginAsOwner(other, DASHBOARD_URL, SECOND_BUSINESS_OWNER_EMAIL);
      const asked = { route: 'one', title: 'Another business: 404', id: processed, status: 404 } as const;
      await api.call(other, { ...asked, code: C.NOT_FOUND });
    },
    TIMEOUT,
  );

  /** The body that prices a bottle going out for the tee of the second order. */
  const quoteBody = (returned: ExchangeableItem['itemId']) => ({
    orderClient: {
      name: `Karim ${ACCOUNT}`,
      phone: '+213555123456',
      wilayaCode: '16',
      communeOns: '1601',
      address: '1 Rue Didouche',
      deliveryType: 'home',
    },
    orderItems: [{ variantId: shop.bottle.variantId, quantity: 1 }],
    returned: [{ itemId: returned, quantity: 1 }],
  });

  async function refuseUndelivered(itemId: string): Promise<void> {
    const store = await storeAndVariant(page, `${ORIGIN}/admin-api`);
    const fresh = await placeOrder(page, ORIGIN, { ...store, name: `Lina ${ACCOUNT}`, confirm: true });
    const id = fresh.id;
    await api.call(page, { route: 'exchangePrefill', title: 'Not delivered yet', id, status: 200 });
    const refused = { route: 'exchangeQuote', title: 'Exchange not possible', id, status: 409 } as const;
    await api.call(page, { ...refused, body: quoteBody(itemId), code: 'returns.exchange-not-delivered' });
  }

  async function exchangeSecond(): Promise<PlacedOrder> {
    const id = shop.second.id;
    const prefill = await api.call<{ returnable: readonly ExchangeableItem[] }>(page, {
      route: 'exchangePrefill',
      title: 'What the exchange starts from',
      id,
      status: 200,
    });
    const itemId = prefill.returnable.find((item) => item.variantId === shop.tee.variantId)?.itemId ?? '';
    await refuseUndelivered(itemId);
    const body = quoteBody(itemId);
    const quoted = { route: 'exchangeQuote', title: 'What it costs', id, body, status: 200 } as const;
    const { total, credit } = await api.call<{ total: number; credit: number }>(page, quoted);
    const place = { route: 'exchange', id, headers: { [IDEMPOTENCY_KEY_HEADER]: randomUUID() } } as const;
    const moved = { ...place, title: 'The amounts changed', body: { ...body, total: total + 1, credit } };
    await api.call(page, { ...moved, status: 409, code: ORDER_PLACEMENT_CODES.TOTAL_CHANGED });
    const placed = { ...place, title: 'Placed', body: { ...body, total, credit }, status: 201 };
    return api.call<PlacedOrder>(page, { ...placed, headers: { [IDEMPOTENCY_KEY_HEADER]: randomUUID() } });
  }

  async function deliver(order: PlacedOrder): Promise<void> {
    const accounts = await carriersApi<CarrierAccountDetails[]>(page, `${ORIGIN}${CARRIER_ROUTES.accounts}`);
    const agentId = accounts.find(({ name }) => name === ACCOUNT)?.id ?? '';
    await carriersApi(page, `${ORIGIN}/orders/confirm/${order.id}`, 'POST', {});
    await carriersApi(page, `${ORIGIN}/orders/dispatch`, 'POST', { ids: [order.id], agentId });
    await parcelEnds(page, order, 'deliver');
  }

  it(
    'exchanges a delivered order and processes what comes back, then writes the transcripts',
    async () => {
      const exchange = await exchangeSecond();
      await deliver(exchange);
      const back = { route: 'exchangeReturn', title: 'What the courier brought back', id: exchange.id } as const;
      // The return opens once the worker has heard of the delivery.
      await vi.waitFor(() => api.call(page, { ...back, body: counted(), status: 200 }), WORKER_WAIT);
      await api.write();
    },
    TIMEOUT,
  );
});
