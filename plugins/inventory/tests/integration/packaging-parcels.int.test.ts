import type { PackagingView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { missingUnitsKit } from './missing-units-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { packStockKit } from './pack-stock-kit';
import { packagingKit } from './packaging-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(960);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const books = orderStockKit(suite, dispatching, orders);
const returns = returnStockKit(suite, dispatching, books);
const kit = { ...books, ...returns, ...missingUnitsKit(dispatching, books, returns) };
const packs = packStockKit(suite, orders, books);
const stock = stockApiKit(dispatching);
const { boxFor, boxed, changed, countsOf, movesOf, amountsOf } = packagingKit(books, stock);
const BY_STAFF = { source: 'staff', actorId: 1 } as const;

describe('packaging follows the parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  it('leaves once per parcel at the price of its sale, whatever the number of units or events', async () => {
    const { variantId, box } = await boxed('Sent in a box');
    const { order } = await kit.sent(variantId, 3);
    await changed(box, { price: 80 });

    await kit.consume(order);
    for (const { topic, payload } of (await kit.publishedOf(order)).reverse()) await kit.deliver(topic, payload);

    expect(await countsOf(box)).toEqual([9, 0]);
    const [event] = await kit.sql<{ payload: unknown }>(
      `SELECT payload FROM outbox_event WHERE topic = 'stock.movement_recorded' AND "aggregateId" = $1
         AND payload->>'reason' = 'order_dispatched'`,
      [box],
    );
    expect(event?.payload).toMatchObject({ itemType: 'package', itemId: box, quantity: 1, unitCost: 50 });
  });

  it('leaves also with goods nobody counts', async () => {
    const variantId = await kit.aProduct('Boxed, never counted');
    const box = await boxFor([variantId]);

    await kit.sentAndHeard(variantId, 1);

    expect(await countsOf(box)).toEqual([9, 0]);
  });

  it('stays with the buyer, also when the goods come back later', async () => {
    const { variantId, box } = await boxed('Delivered in a box');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.hear(parcelId, 'delivered', BY_STAFF);
    await kit.consume(order);
    await kit.cameBack(order, 2, { arrived: 2, damaged: 1 });
    await kit.consume(order);

    expect(await movesOf(box)).toEqual(['order_dispatched']);
    expect(await countsOf(box)).toEqual([9, 0]);
    expect(await amountsOf(order)).toEqual([-50]);
  });

  it.each([
    ['restocked', { arrived: 2 }, [[10, 0], ['order_dispatched', 'return_restocked'], []]],
    ['damaged', { arrived: 2, damaged: 1 }, [[9, 1], ['order_dispatched', 'return_damaged'], [-50]]],
    ['missing', { arrived: 0 }, [[9, 0], ['order_dispatched'], []]],
  ])('of a refused parcel is what its goods are: %s', async (title, arrived, ended) => {
    const { variantId, box } = await boxed(`Refused, ${title}`);
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.hear(parcelId, 'returned', BY_STAFF);
    await kit.consume(order);
    const onItsWay = [await countsOf(box), await amountsOf(order)];

    await kit.cameBack(order, 2, arrived);
    await kit.consume(order);

    expect(onItsWay).toEqual([[9, 0], []]);
    expect([await countsOf(box), await movesOf(box), await amountsOf(order)]).toEqual(ended);
  });

  it.each([
    ['restocked', { arrived: 2 }, [[10, 0], ['order_dispatched', 'return_restocked'], []]],
    ['damaged', { arrived: 2, damaged: 2 }, [[9, 1], ['order_dispatched', 'return_damaged'], [-50]]],
  ])('comes back %s once a delivery whose goods came back turns out to be a refusal', async (title, arrived, ended) => {
    const { variantId, box } = await boxed(`Not delivered, ${title}`);
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.hear(parcelId, 'delivered', BY_STAFF);
    await kit.cameBack(order, 2, arrived);
    await kit.consume(order);
    const [whileDelivered, shelf] = [await countsOf(box), await kit.levelOf(variantId)];

    await kit.correctEnd(order, 'returned');
    await kit.consume(order);
    await kit.consume(order);

    expect(whileDelivered).toEqual([9, 0]);
    expect([await countsOf(box), await movesOf(box), await amountsOf(order)]).toEqual(ended);
    expect(await kit.levelOf(variantId)).toEqual(shelf);
    await kit.expectBooksToAgree(variantId);
  });

  it('is with the buyer once the carrier delivered what staff had marked Returned and restocked', async () => {
    const { variantId, box } = await boxed('Returned by hand');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    expect(await kit.moveOrder(order, 'Returned')).toBe('Returned');
    await kit.cameBack(order, 2, { arrived: 2 });
    await kit.consume(order);
    const byHand = await countsOf(box);

    await kit.hear(parcelId, 'delivered');
    await kit.consume(order);
    await kit.consume(order);

    expect([byHand, await countsOf(box)]).toEqual([
      [10, 0],
      [9, 0],
    ]);
    expect(await movesOf(box)).toEqual(['order_dispatched', 'return_restocked', 'return_reversed']);
    expect(await amountsOf(order)).toEqual([-50]);
    await kit.expectBooksToAgree(variantId);
  });

  it('is back once the carrier returned what staff had marked Delivered and restocked', async () => {
    const { variantId, box } = await boxed('Delivered by hand');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.moveFulfilment(order, 'Delivered');
    await kit.cameBack(order, 2, { arrived: 2 });
    await kit.consume(order);
    const byHand = await countsOf(box);

    await kit.hear(parcelId, 'returned');
    await kit.consume(order);
    await kit.consume(order);

    expect([byHand, await countsOf(box)]).toEqual([
      [9, 0],
      [10, 0],
    ]);
    expect(await amountsOf(order)).toEqual([]);
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['restock', [10, 0]],
    ['damaged', [9, 1]],
    ['written-off', [9, 1]],
  ] as const)('of missing units settled as %s follows them', async (outcome, counts) => {
    const { variantId, box } = await boxed(`Settled ${outcome}`);
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.hear(parcelId, 'returned', BY_STAFF);
    const returnId = await kit.cameBack(order, 2, { arrived: 0 });

    await kit.settled(await kit.idOf(returnId), { outcome, seen: 2 });

    expect(await countsOf(box)).toEqual(counts);
  });

  it('of a return that never happened is out again', async () => {
    const { variantId, box } = await boxed('Undone');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.hear(parcelId, 'returned', BY_STAFF);
    const returnId = await kit.cameBack(order, 2, { arrived: 2, damaged: 2 });
    const whileBack = await countsOf(box);

    await kit.correctEnd(order, 'on_the_way', { reverseReturnIds: [returnId] });
    await kit.consume(order);

    expect([whileBack, await countsOf(box)]).toEqual([
      [9, 1],
      [9, 0],
    ]);
    expect(await movesOf(box)).toEqual(['order_dispatched', 'return_damaged', 'return_reversed']);
    expect(await amountsOf(order)).toEqual([]);
  });

  it('is lost with its parcel, and found with it, also once staff took the lost one off the damaged', async () => {
    const { variantId, box } = await boxed('Lost in a box');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.markLost(parcelId);
    await kit.consume(order);
    const lost = [await countsOf(box), await amountsOf(order)];
    expect((await stock.adjustPackaging(box, { delta: 1, reason: 'damaged' })).status).toBe(204);

    await kit.correctEnd(order, 'on_the_way');
    await kit.consume(order);

    expect(lost).toEqual([[9, 1], [-50]]);
    expect([await countsOf(box), await amountsOf(order)]).toEqual([[10, -1], []]);
  });

  it('comes back with a parcel that was taken back', async () => {
    const { variantId, box } = await boxed('Taken back');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);

    await kit.undispatched(order, parcelId);
    await kit.consume(order);
    await kit.consume(order);

    expect(await countsOf(box)).toEqual([10, 0]);
    expect(await movesOf(box)).toEqual(['order_dispatched', 'dispatch_cancelled']);
  });

  it('of a second parcel is what is linked then, and the first one is given back', async () => {
    const { variantId, productId, box } = await boxed('Sent twice');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.undispatched(order, parcelId);
    await changed(box, { productIds: [] });
    const other = await stock.packaged({ name: 'Bag', price: undefined, productIds: [productId] });

    await kit.handed(order);
    await kit.consume(order);

    expect([await countsOf(box), await countsOf(other)]).toEqual([
      [10, 0],
      [9, 0],
    ]);
  });

  it('keeps its first choice and price when another dispatch takes over the open fulfilment', async () => {
    const { variantId, productId, box } = await boxed('Taken over');
    const order = await kit.ordered(variantId, 2);
    await kit.port.opened(kit.a(), order);
    await changed(box, { price: 80, productIds: [] });
    const other = await stock.packaged({ name: 'Bag', productIds: [productId] });

    const parcelId = await kit.handed(order);
    await kit.consume(order);
    await kit.hear(parcelId, 'delivered', BY_STAFF);

    expect([await countsOf(box), await countsOf(other)]).toEqual([
      [9, 0],
      [10, 0],
    ]);
    expect(await amountsOf(order)).toEqual([-50]);
  });

  it('is never taken for a parcel sent before it was linked, or once archived', async () => {
    const { variantId } = await kit.counted('Linked later');
    const { order } = await kit.sentAndHeard(variantId, 1);
    const box = await boxFor([variantId]);
    await kit.consume(order);
    const late = await countsOf(box);
    await changed(box, { isArchived: true });

    await kit.sentAndHeard(variantId, 1);

    expect([late, await countsOf(box)]).toEqual([
      [10, 0],
      [10, 0],
    ]);
  });

  it('is one box for two products of a pack, and the box of the pack itself', async () => {
    const { variantId: shirt } = await kit.counted('Packed shirt');
    const { variantId: cap } = await kit.counted('Packed cap');
    const pack = await packs.packOf('Boxed pack', shirt, cap);
    const [shared, ofPack] = [await boxFor([shirt, cap]), await boxFor([pack])];
    const order = await packs.ordered([packLine(pack, [shirt, cap])]);

    await kit.handed(order);
    await kit.consume(order);

    expect([await countsOf(shared), await countsOf(ofPack)]).toEqual([
      [9, 0],
      [9, 0],
    ]);
  });

  it('is listed as available, in transit, with buyers and damaged, which add up', async () => {
    const { variantId, box } = await boxed('Listed');
    await kit.sentAndHeard(variantId, 1);
    const delivered = await kit.sentAndHeard(variantId, 1);
    await kit.hear(delivered.parcelId, 'delivered', BY_STAFF);
    const refused = await kit.sentAndHeard(variantId, 1);
    await kit.hear(refused.parcelId, 'returned', BY_STAFF);
    await kit.cameBack(refused.order, 1, { arrived: 1, damaged: 1 });

    const packages = (await stock.packagings()).body['packages'] as PackagingView[];

    expect(packages.find(({ id }) => id === box)).toMatchObject({
      ...{ available: 7, transit: 1, delivered: 1, damaged: 1 },
    });
  });

  it('is counted for each of several orders heard at once', async () => {
    const { variantId, box } = await boxed('Heard together');
    const [first, second] = [await kit.sent(variantId, 1), await kit.sent(variantId, 1)];

    await Promise.all([kit.consume(first.order), kit.consume(second.order)]);

    expect(await countsOf(box)).toEqual([8, 0]);
  });
});
