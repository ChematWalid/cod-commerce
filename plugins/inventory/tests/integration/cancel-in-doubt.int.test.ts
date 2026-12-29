import type { PermissionKey } from '@cod/shared';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { packGoodsKit } from '../../../order-intake/tests/integration/pack-goods-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { type LimitedStore, orderUsesKit } from '../../../order-ops/tests/integration/order-uses-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { packStockKit } from './pack-stock-kit';
import { parcelDoubtKit } from './parcel-doubt-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(451);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const { settle, takeOver, inDoubt } = parcelDoubtKit(suite, dispatching, kit);
const { unconfirmed } = takeoverKit(suite, dispatching);
const { twoPacksAndAShirt, outOf } = packStockKit(suite, orders, kit);
const goods = packGoodsKit(suite);
const uses = orderUsesKit(suite, orders);

const VIEW: readonly PermissionKey[] = ['orders.view', 'orders.view-all'];
const IN_DOUBT = [409, 'order-ops.parcel-in-doubt'];
const LOCK_ORDER_SQL = 'SELECT 1 FROM "order" WHERE id = $1 FOR UPDATE';
const LOCK_OFFER_SQL = 'SELECT 1 FROM offers_offer WHERE id = $1 FOR UPDATE';

const codeOf = (answer: Parameters<typeof fieldsOf>[0]) => [answer.status, fieldsOf(answer)['code']];
const cancel = ({ codOrderId }: ConfirmedOrder, ...neverSentParcelIds: string[]) =>
  dispatching
    .api()
    .rest(
      'POST',
      `/orders/cancel/${codOrderId}`,
      neverSentParcelIds.length === 0 ? {} : { neverSentParcelIds, note: 'Changed their mind' },
    );
const statusOf = async (order: ConfirmedOrder) => (await dispatching.orderRowOf(order))['status'];
const editsOf = ({ codOrderId }: ConfirmedOrder) =>
  kit.sql<{ payload: unknown }>(
    `SELECT payload FROM order_event WHERE "codOrderId" = $1 AND kind = 'edit' ORDER BY id`,
    [codOrderId],
  );

afterEach(() => dispatching.api().asOwner(kit.a()));

describe('cancelling an order whose parcel is in doubt (D6143)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('settles the parcel and cancels at once when it was never sent', async () => {
    const { variantId, order, parcelId } = await inDoubt('Never sent, cancelled');

    const cancelled = await cancel(order, parcelId);

    expect([cancelled.status, fieldsOf(cancelled)['status']]).toEqual([200, 'canceled']);
    expect(await statusOf(order)).toBe('Cancelled');
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'failed', neverSentBy: 'member' });
    expect(await editsOf(order)).toEqual([{ payload: { changedFields: ['parcelNeverSent'] } }]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('does both or neither: one more parcel in doubt keeps the first unanswered and its units off the shelf', async () => {
    const { variantId, order, parcelId } = await inDoubt('Two in doubt', false);
    const agentId = await dispatching.account('finds');
    const second = await unconfirmed(false, order, { agentId, retryUnanswered: true });

    const refused = await cancel(order, parcelId);
    const between = [await dispatching.rowOf(parcelId), await kit.levelOf(variantId), await editsOf(order)];
    const cancelled = await cancel(order, second.parcelId, parcelId);

    expect(codeOf(refused)).toEqual(IN_DOUBT);
    expect(between).toEqual([expect.objectContaining({ neverSentAt: null }), { onHand: 3, allocated: 0 }, []]);
    expect(cancelled.status).toBe(200);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('says on the order that an answer is awaited, until someone gives it', async () => {
    const { order, parcelId } = await inDoubt('Awaited');
    const awaited = async () => {
      const detail = await dispatching.api().rest('GET', `/orders/${order.codOrderId}/detail`);
      return [detail.body['awaitsParcelAnswer'], detail.body['editReach']];
    };

    const before = await awaited();
    await settle(order, { parcelId, answer: 'neverSent' });

    expect([before, await awaited()]).toEqual([
      [true, 'contact'],
      [false, 'all'],
    ]);
  });

  it('cancels nothing when the parcel was sent: the order is Shipped, and cannot be cancelled then', async () => {
    const { variantId, order, parcelId } = await inDoubt('Sent after all', false);

    const settled = await settle(order, { parcelId, answer: 'carrierHasIt', trackingNumber: `SENT-${parcelId}` });
    const cancelled = await cancel(order, parcelId);

    expect(settled.body).toEqual({ outcome: 'shipped', shortItems: [] });
    expect(codeOf(cancelled)).toEqual([409, 'order-ops.parcel-answer-outdated']);
    expect(await statusOf(order)).toBe('Shipped');
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
  });

  it('refuses "never sent" for a parcel the carrier turned out to have', async () => {
    const { order, parcelId } = await inDoubt('Found meanwhile');
    await takeOver();

    expect(codeOf(await cancel(order, parcelId))).toEqual([409, 'order-ops.parcel-answer-outdated']);
    expect(await statusOf(order)).toBe('Shipped');
  });

  it('needs both keys, and answers 404 for an order of another business', async () => {
    const { variantId, order, parcelId } = await inDoubt('Both keys');
    const as = async (...keys: PermissionKey[]) => {
      await dispatching.api().asMember(kit.a(), [...VIEW, ...keys]);
      return codeOf(await cancel(order, parcelId));
    };

    const onlyCancel = await as('orders.cancel');
    const [onlySettle] = await as('orders.parcels.settle-doubt');
    await dispatching.api().asOwner(kit.b());
    const foreign = await cancel(order, parcelId);
    const unchanged = [await dispatching.rowOf(parcelId), await kit.levelOf(variantId)];
    const both = await as('orders.cancel', 'orders.parcels.settle-doubt');

    expect(onlyCancel).toEqual([403, 'order-ops.parcel-answer-forbidden']);
    expect(onlySettle).toBe(403);
    expect(codeOf(foreign)).toEqual([404, 'order-ops.order-not-found']);
    expect(unchanged).toEqual([expect.objectContaining({ neverSentAt: null }), { onHand: 3, allocated: 0 }]);
    expect(both).toEqual([200, undefined]);
  });

  it('refuses a body with no parcel in its list, and never takes one in a bulk cancel', async () => {
    const { order, parcelId } = await inDoubt('Bad bodies');
    const body = { neverSentParcelIds: [] };
    const empty = await dispatching.api().rest('POST', `/orders/cancel/${order.codOrderId}`, body);
    const bulkBody = { ids: [order.codOrderId], status: 'canceled', neverSentParcelIds: [parcelId] };
    const bulk = await dispatching.api().rest('POST', '/orders/bulk', bulkBody);

    expect([empty.status, bulk.status]).toEqual([400, 400]);
    expect(await statusOf(order)).toBe('Confirmed');
  });

  it('is answered with its reason by a bulk cancel, which goes on with the others', async () => {
    const { order } = await inDoubt('In bulk');
    const other = await kit.ordered((await kit.counted('Beside it')).variantId);
    const ids = [order.codOrderId, other.codOrderId];

    const bulk = await dispatching.api().rest('POST', '/orders/bulk', { ids, status: 'canceled' });

    expect(bulk.body).toEqual([
      { id: order.codOrderId, ok: false, code: 'order-ops.parcel-in-doubt' },
      { id: other.codOrderId, ok: true },
    ]);
  });
});

describe('at the same time as another flow', { timeout: TEST_TIMEOUT_MS }, () => {
  let limited: LimitedStore;
  beforeAll(async () => {
    limited = await uses.limitedStoreOf(kit.a());
  });

  it.each([
    ['the order placed', ['place', 'cancel']],
    ['the cancel', ['cancel', 'place']],
  ] as const)(
    'an order placed with the same offer and product and the cancel both finish, %s first',
    async (first, turns) => {
      const digit = first === 'the cancel' ? '1' : '2';
      const placed = await uses.placeFor(limited, `055582000${digit}`);
      await orders.move(limited.store, placed.orderId, 'Confirmed');
      const order = { ...placed, storeId: limited.store.id };
      const before = { uses: await uses.usesOf(limited), level: await kit.levelOf(limited.plain) };
      const { parcelId } = await unconfirmed(false, order);
      const draft = await uses.draftFor(limited, `055583000${digit}`);
      await dispatching.api().asOwner(kit.a());
      const sides = {
        place: (): Promise<unknown> => uses.submitDraft(limited, draft),
        cancel: async (): Promise<unknown> => (await cancel(order, parcelId)).status,
      };

      const finished = await kit.whileHeld(
        LOCK_OFFER_SQL,
        limited.offerId,
        turns.map((turn) => sides[turn]),
      );

      expect(finished.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
      expect(finished[turns.indexOf('cancel')]).toMatchObject({ value: 200 });
      expect(await uses.usesOf(limited)).toEqual(before.uses);
      expect(await kit.levelOf(limited.plain)).toEqual(before.level);
    },
  );

  it.each([
    [
      'the carrier',
      ['late yes', 'cancel'],
      [409, 'order-ops.parcel-answer-outdated'],
      { status: 'Shipped', onHand: 3 },
    ],
    ['the cancel', ['cancel', 'late yes'], [200, undefined], { status: 'Cancelled', onHand: 5 }],
  ] as const)('against a late yes, %s first', async (first, turns, answered, { status, onHand }) => {
    const { variantId, order, parcelId } = await inDoubt(`Late yes against the cancel, ${first} first`);
    const sides = {
      'late yes': async (): Promise<unknown> => takeOver(),
      cancel: async (): Promise<unknown> => codeOf(await cancel(order, parcelId)),
    };

    const finished = await kit.whileHeld(
      LOCK_ORDER_SQL,
      order.orderId,
      turns.map((turn) => sides[turn]),
    );

    expect(finished[turns.indexOf('cancel')]).toEqual({ status: 'fulfilled', value: answered });
    expect(await statusOf(order)).toBe(status);
    expect(await kit.levelOf(variantId)).toEqual({ onHand, allocated: 0 });
  });

  it.each([
    ['the count', ['count', 'release']],
    ['the release', ['release', 'count']],
  ] as const)('a count and the units coming back both finish, %s first', async (first, turns) => {
    const { variantId, itemId, order, parcelId } = await inDoubt(`Counted while released, ${first}`);
    const sides = {
      count: async (): Promise<unknown> => (await stock.adjust(itemId, { delta: -1, reason: 'stock_count' })).status,
      release: async (): Promise<unknown> => (await settle(order, { parcelId, answer: 'neverSent' })).status,
    };

    const finished = await kit.whileHeld(
      LOCK_LEVEL_SQL,
      variantId,
      turns.map((turn) => sides[turn]),
    );

    expect(finished).toEqual([200, 200].map((value) => ({ status: 'fulfilled', value })));
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 4, allocated: 2 });
    await kit.expectBooksToAgree(variantId);
  });
});

describe('a pack in doubt', { timeout: TEST_TIMEOUT_MS }, () => {
  const packInDoubt = async (name: string) => {
    const sent = await twoPacksAndAShirt(name);
    const lost = await unconfirmed(false, sent.order);
    return { ...sent, parcelId: lost.parcelId, levels: [await kit.levelOf(sent.shirt), await kit.levelOf(sent.cap)] };
  };

  it('keeps the products inside it off the shelf, and "never sent" brings each back', async () => {
    const { shirt, cap, order, parcelId, levels } = await packInDoubt('Doubted, never sent');

    const settled = await settle(order, { parcelId, answer: 'neverSent' });

    expect(levels).toEqual([
      { onHand: 2, allocated: 0 },
      { onHand: 3, allocated: 0 },
    ]);
    expect(settled.status).toBe(200);
    expect(await kit.levelOf(shirt)).toEqual({ onHand: 5, allocated: 3 });
    expect(await kit.levelOf(cap)).toEqual({ onHand: 5, allocated: 2 });
    for (const variantId of [shirt, cap]) await kit.expectBooksToAgree(variantId);
    await goods.expectStockMatchesUnits(order.codOrderId);
  });

  it('ships the products inside it once the carrier has it', async () => {
    const { shirt, cap, order, parcelId } = await packInDoubt('Doubted, sent');

    const answer = { parcelId, answer: 'carrierHasIt', trackingNumber: `PACK-${parcelId}` };
    const settled = await settle(order, answer);
    await kit.consume(order);

    expect(settled.body).toEqual({ outcome: 'shipped', shortItems: [] });
    expect(await outOf(order)).toMatchObject([
      { variantId: shirt, outQty: 3 },
      { variantId: cap, outQty: 2 },
    ]);
    for (const variantId of [shirt, cap]) await kit.expectBooksToAgree(variantId);
  });
});
