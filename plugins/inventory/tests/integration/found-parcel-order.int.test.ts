import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { fixedLinesKit } from '../../../order-ops/tests/integration/fixed-lines-kit';
import { aGiftAndAddonToken, orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { foundOrderKit } from './found-order-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { packStockKit } from './pack-stock-kit';
import { editedSinceKit, parcelDoubtKit } from './parcel-doubt-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(455);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const back = returnStockKit(suite, dispatching, kit);
const doubts = parcelDoubtKit(suite, dispatching, kit);
const { inDoubt, settle, takeOver, forgetAnswer } = doubts;
const editedSince = editedSinceKit(orders, kit, doubts);
const found = foundOrderKit(dispatching, kit, doubts);
const { unconfirmed } = takeoverKit(suite, dispatching);
const { twoPacksAndAShirt } = packStockKit(suite, orders, kit);
const { discounted } = fixedLinesKit(suite, orders);
const stock = stockApiKit(dispatching);

const reasonsOf = async (order: Parameters<typeof kit.historyOf>[0]) =>
  (await kit.historyOf(order)).map(({ reason, quantity }) => [reason, quantity]);

describe('a found parcel whose order was edited since', { timeout: TEST_TIMEOUT_MS }, () => {
  it('becomes an order of its own with what it was sent with, and the first order keeps its own goods', async () => {
    const edited = await editedSince('Edited since');

    const made = await found.foundByTheCarrier(edited.order, edited.parcelId);

    expect(await dispatching.orderRowOf(made)).toMatchObject({
      status: 'Shipped',
      trackingNumber: edited.numberAtCarrier,
      offerIds: [],
    });
    expect(await dispatching.rowOf(edited.parcelId)).toMatchObject({
      ...{ state: 'failed', ownOrderId: made.codOrderId, sentOrder: null, foundNumber: edited.numberAtCarrier },
    });
    expect(await found.linesOf(made)).toMatchObject([{ variantId: edited.variantId, quantity: 2 }]);
    expect(await found.vendureTotalOf(made)).toBe((await found.moneyOf(made))['total']);
    expect(await dispatching.orderRowOf(edited.order)).toMatchObject({ status: 'Confirmed', trackingNumber: null });
    expect(await kit.levelOf(edited.variantId)).toEqual({ onHand: 3, allocated: 0 });
    expect(await kit.levelOf(edited.editedTo)).toEqual({ onHand: 5, allocated: 1 });
    expect(await reasonsOf(made)).toEqual([['order_dispatched', 2]]);
    for (const id of [edited.variantId, edited.editedTo]) await kit.expectBooksToAgree(id);
  });

  it('is made once, and a carrier that later forgets the parcel changes nothing', async () => {
    const { order, parcelId } = await editedSince('Forgotten later');
    const made = await found.foundByTheCarrier(order, parcelId);
    const before = await dispatching.rowOf(parcelId);

    await dispatching.passGrace(parcelId);
    await takeOver();

    expect(await found.ownOrdersOf(order)).toEqual([made]);
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ ownOrderId: before['ownOrderId'], neverSentAt: null });
    expect(await found.doubtsOf(order)).toEqual([]);
  });

  it('is told to no one as a new order, and each page names the other order', async () => {
    const { order, parcelId } = await editedSince('Told nobody');
    const made = await found.foundByTheCarrier(order, parcelId);

    const topics = await kit.sql<{ topic: string }>('SELECT topic FROM outbox_event WHERE "aggregateId" = $1', [
      made.codOrderId,
    ]);

    expect(topics.map(({ topic }) => topic)).not.toEqual(expect.arrayContaining(['order.placed']));
    expect(topics.map(({ topic }) => topic)).not.toEqual(expect.arrayContaining(['order.confirmed']));
    expect(await found.detailOf(made)).toMatchObject({
      foundParcel: { firstOrder: { id: order.codOrderId }, madeOrders: [] },
    });
    expect(await found.detailOf(order)).toMatchObject({
      foundParcel: { firstOrder: null, madeOrders: [{ id: made.codOrderId }] },
    });
  });
});

describe('what the parcel was sent with', { timeout: TEST_TIMEOUT_MS }, () => {
  it('offers, a gift, an add-on and a manual discount add up to the same total', async () => {
    const [{ variantId: giftable }, { variantId: scarf }] = [await kit.counted('Giftable'), await kit.counted('Scarf')];
    const store = kit.storeOf(kit.a());
    const token = aGiftAndAddonToken({ giftable, scarf, giftOfferId: '9001', addonOfferId: '9002' });
    const placed = await discounted(await orders.placeToken(store, token, '+213555190001'));
    await orders.move(store, placed.orderId, 'Confirmed');
    const order = { ...placed, storeId: store.id };
    const sent = [await found.moneyOf(order), await found.linesOf(order)];
    const { parcelId } = await unconfirmed(true, order);
    await settle(order, { parcelId, answer: 'neverSent' });
    await kit.cancelOrder(order);

    const made = await found.foundByTheCarrier(order, parcelId);

    expect([await found.moneyOf(made), await found.linesOf(made)]).toEqual(sent);
    expect(await found.vendureTotalOf(made)).toBe((await found.moneyOf(made))['total']);
    for (const id of [giftable, scarf]) await kit.expectBooksToAgree(id);
  });

  it('two packs and a loose unit leave the shelf as the products inside them', async () => {
    const { shirt, cap, order } = await twoPacksAndAShirt('Found packs');
    const { parcelId } = await unconfirmed(true, order);
    await settle(order, { parcelId, answer: 'neverSent' });
    await kit.cancelOrder(order);

    await found.foundByTheCarrier(order, parcelId);

    expect(await kit.levelOf(shirt)).toEqual({ onHand: 2, allocated: 0 });
    expect(await kit.levelOf(cap)).toEqual({ onHand: 3, allocated: 0 });
    for (const id of [shirt, cap]) await kit.expectBooksToAgree(id);
  });

  it('is taken from an empty shelf and a switched-off product too', async () => {
    const { order, parcelId, variantId, itemId } = await editedSince('Empty shelf');
    expect((await stock.adjust(itemId, { delta: -5, reason: 'stock_count' })).status).toBe(200);
    await kit.sql('UPDATE product_variant SET enabled = false WHERE id = $1', [variantId]);

    const made = await found.foundByTheCarrier(order, parcelId);

    expect(await dispatching.orderRowOf(made)).toMatchObject({ status: 'Shipped' });
    await kit.expectBooksToAgree(variantId);
  });

  it('makes nothing once a product in it was deleted, and the page says why', async () => {
    const { order, parcelId, variantId, numberAtCarrier } = await editedSince('Deleted since');
    await kit.sql('UPDATE product_variant SET "deletedAt" = now() WHERE id = $1', [variantId]);
    await forgetAnswer(parcelId);

    await takeOver();

    expect(await found.ownOrdersOf(order)).toEqual([]);
    expect(await found.doubtsOf(order)).toMatchObject([
      {
        ...{ parcelId, state: 'notAdopted', foundNumber: numberAtCarrier },
        ...{ blockedBy: 'productDeleted', answers: ['handledByHand'] },
      },
    ]);
  });
});

describe('after a member said "never sent"', { timeout: TEST_TIMEOUT_MS }, () => {
  it('the found parcel waits for one click, which makes its order', async () => {
    const { order, parcelId, variantId } = await inDoubt('Cancelled since');
    await settle(order, { parcelId, answer: 'neverSent' });
    await kit.cancelOrder(order);
    await takeOver();
    const waiting = [await found.ownOrdersOf(order), await found.doubtsOf(order), await kit.levelOf(variantId)];

    const answer = await found.makeFor(order, parcelId);
    const made = await found.onlyOwnOrderOf(order);
    await kit.consume(made);

    expect(waiting).toMatchObject([[], [{ leadsTo: 'ownOrder', answers: ['carrierHasIt'] }], { onHand: 5 }]);
    expect(answer.body).toMatchObject({ outcome: 'ownOrder', shortItems: [], ownOrder: { id: made.codOrderId } });
    expect(await dispatching.orderRowOf(order)).toMatchObject({ status: 'Cancelled' });
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('only a member with the key, of the same business, can click', async () => {
    const { order, parcelId } = await editedSince('Not theirs to make');
    await takeOver();

    await dispatching.api().asMember(kit.a(), ['orders.view', 'orders.view-all', 'orders.dispatch']);
    const withoutKey = await found.makeFor(order, parcelId);
    await dispatching.api().asOwner(kit.b());
    const foreign = await found.makeFor(order, parcelId);
    await dispatching.api().asOwner(kit.a());

    expect([withoutKey.status, foreign.status]).toEqual([403, 404]);
    expect(await found.ownOrdersOf(order)).toEqual([]);
  });
});

describe('the order of a found parcel ends like any other', { timeout: TEST_TIMEOUT_MS }, () => {
  const ended = async (title: string) => {
    const atStart = await back.atCarrier();
    const edited = await editedSince(title);
    const made = await found.foundByTheCarrier(edited.order, edited.parcelId);
    return { ...edited, made, atStart };
  };

  it('delivered', async () => {
    const { made, variantId, atStart } = await ended('Found, delivered');

    await kit.hear(made.parcelId, 'delivered');
    await kit.consume(made);

    expect(await dispatching.orderRowOf(made)).toMatchObject({ status: 'Delivered' });
    expect(await back.atCarrier()).toBe(atStart);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('returned, and back on the shelf', async () => {
    const { made, variantId, atStart } = await ended('Found, returned');

    await kit.hear(made.parcelId, 'returned');
    await kit.consume(made);
    await back.cameBack(made, 2, { arrived: 2 });

    expect(await back.atCarrier()).toBe(atStart);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('lost', async () => {
    const { made, variantId, atStart } = await ended('Found, lost');

    await back.markLost(made.parcelId);
    await kit.consume(made);

    expect(await reasonsOf(made)).toEqual([
      ['order_dispatched', 2],
      ['parcel_lost', 2],
    ]);
    expect(await back.atCarrier()).toBe(atStart);
    await kit.expectBooksToAgree(variantId);
  });
});

describe('an order made for a found parcel, taken back', { timeout: TEST_TIMEOUT_MS }, () => {
  it('is refused by every way to send it, the others still go, and it can be cancelled', async () => {
    const edited = await editedSince('Taken back');
    const made = await found.foundByTheCarrier(edited.order, edited.parcelId);
    await kit.undispatched(made, made.parcelId);
    const other = await kit.ordered((await kit.counted('Goes along')).variantId);
    const agentId = edited.accountId;
    const ids = [made.codOrderId, other.codOrderId];
    const refused = [expect.objectContaining({ codOrderId: made.codOrderId, reason: 'madeForFoundParcel' })];

    const checked = await dispatching.api().rest('POST', '/orders/dispatch/preflight', { ids, agentId });
    const single = await dispatching.dispatch({ ids: [made.codOrderId], agentId, retryUnanswered: true });
    const singleJobs = [...dispatching.jobs];
    const bulk = await dispatching.dispatch({ ids, agentId });
    const bulkJobs = dispatching.jobs.length;
    const cancelled = await dispatching.api().rest('POST', `/orders/cancel/${made.codOrderId}`, {});

    expect(fieldsOf(checked)['preflightFailures']).toEqual(refused);
    expect([single.failures, singleJobs]).toEqual([refused, []]);
    expect([bulk.failures, bulkJobs]).toEqual([refused, 1]);
    expect(cancelled.status).toBe(200);
    await kit.consume(made);
    expect(await kit.levelOf(edited.variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(edited.variantId);
  });
});
