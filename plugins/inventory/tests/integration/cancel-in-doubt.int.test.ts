import { DISPATCH_ROUTES, type PermissionKey } from '@cod/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { packGoodsKit } from '../../../order-intake/tests/integration/pack-goods-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { packStockKit } from './pack-stock-kit';
import { editedSinceKit, parcelDoubtKit } from './parcel-doubt-kit';

const suite = orderStockSuite(451);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const doubts = parcelDoubtKit(suite, dispatching, kit);
const { settle, takeOver, inDoubt, forgetAnswer } = doubts;
const editedSince = editedSinceKit(orders, kit, doubts);
const { unconfirmed } = takeoverKit(suite, dispatching);
const { twoPacksAndAShirt, outOf } = packStockKit(suite, orders, kit);
const goods = packGoodsKit(suite);

const VIEW: readonly PermissionKey[] = ['orders.view', 'orders.view-all'];
const IN_DOUBT = [409, 'order-ops.parcel-in-doubt'];

const codeOf = (answer: Parameters<typeof fieldsOf>[0]) => [answer.status, fieldsOf(answer)['code']];
const cancel = ({ codOrderId }: ConfirmedOrder, ...neverSentParcelIds: string[]) =>
  dispatching
    .api()
    .rest(
      'POST',
      `/orders/cancel/${codOrderId}`,
      neverSentParcelIds.length === 0 ? {} : { neverSentParcelIds, note: 'Changed their mind' },
    );
const detailOf = async ({ codOrderId }: ConfirmedOrder) =>
  (await dispatching.api().rest('GET', `/orders/${codOrderId}/detail`)).body;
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
      const { awaitsParcelAnswer, editReach } = await detailOf(order);
      return [awaitsParcelAnswer, editReach];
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

    expect(settled.body).toEqual({ outcome: 'shipped', shortItems: [], ownOrder: null });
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

  it('cancels plainly once the parcel was found and, the order edited since, became an order of its own', async () => {
    const { order, parcelId, variantId, editedTo } = await editedSince('Cannot follow');
    await forgetAnswer(parcelId);
    const awaited = [(await detailOf(order))['awaitsParcelAnswer'], codeOf(await cancel(order))];

    await takeOver();
    const offered = await dispatching.api().rest('GET', pathOf(DISPATCH_ROUTES.doubts, order.codOrderId));
    const after = (await detailOf(order))['awaitsParcelAnswer'];
    const cancelled = await cancel(order);

    expect(awaited).toEqual([true, IN_DOUBT]);
    expect(offered.body).toEqual([]);
    expect([after, cancelled.status, await statusOf(order)]).toEqual([false, 200, 'Cancelled']);
    expect(await dispatching.rowOf(parcelId)).toMatchObject({
      state: 'failed',
      foundNumber: expect.any(String) as unknown,
      ownOrderId: expect.any(String) as unknown,
    });
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    expect(await kit.levelOf(editedTo)).toEqual({ onHand: 5, allocated: 0 });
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

    expect(settled.body).toEqual({ outcome: 'shipped', shortItems: [], ownOrder: null });
    expect(await outOf(order)).toMatchObject([
      { variantId: shirt, outQty: 3 },
      { variantId: cap, outQty: 2 },
    ]);
    for (const variantId of [shirt, cap]) await kit.expectBooksToAgree(variantId);
  });
});
