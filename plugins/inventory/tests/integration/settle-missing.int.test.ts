import { randomUUID } from 'node:crypto';
import { toSnowflake } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit, LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { codeOf, missingUnitsKit } from './missing-units-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(896);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const returns = returnStockKit(suite, dispatching, goods);
const kit = { ...goods, ...returns, ...missingUnitsKit(dispatching, goods, returns) };
const { stock } = kit;
const { inTransaction } = stockKit(suite, dispatching);
const bookOf = () => suite.app.get(LocationBook);
const places = dispatchPlacesKit({ dispatching, kit: goods, stock, inTransaction, bookOf });

const anId = expect.stringMatching(/^\d+$/u) as string;
const anInstant = expect.any(String) as string;

describe('settling the missing units of a return', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => stock.asOwnerOf(kit.a()));

  it.each([
    ['restock', { restocked: 2, damaged: 0, missing: 1, writtenOff: 0 }, ['missing_found', 'shelf', 'in'], [4, 0]],
    ['damaged', { restocked: 1, damaged: 1, missing: 1, writtenOff: 0 }, ['missing_damaged', 'damaged', 'in'], [3, 1]],
    [
      'written-off',
      { restocked: 1, damaged: 0, missing: 1, writtenOff: 1 },
      ['missing_written_off', 'carrier', 'out'],
      [3, 0],
    ],
  ] as const)('as %s moves one unit, records it and tells it', async (outcome, figures, move, stockAfter) => {
    const { id, variantId, itemId, order, returnId, parcelId } = await kit.missingAfter(`Settled as ${outcome}`);
    await stock.edit(itemId, { price: 1_500 });

    const left = await kit.settled(id, { outcome, note: 'Carrier agent called' });

    expect(left).toEqual({ id, missing: 1, writtenOff: outcome === 'written-off' ? 1 : 0 });
    expect(await kit.figuresOf(id)).toEqual(figures);
    const [reason, bucket, direction] = move;
    expect(await kit.lastMoveOf(order)).toMatchObject({
      ...{ reason, bucket, direction, quantity: 1, unitCost: 900, note: 'Carrier agent called', returnId, parcelId },
      locationId: outcome === 'restock' ? anId : null,
    });
    const { codOrderId, storeId } = order;
    const facts = { returnId, codOrderId, storeId, variantId };
    expect(await kit.eventsOf(order)).toEqual([{ settlementId: anId, ...facts, recordedAt: anInstant }]);
    expect([(await kit.levelOf(variantId)).onHand, await kit.damagedOf(variantId)]).toEqual(stockAfter);
    expect(await stock.activityOf(variantId)).toEqual(
      expect.arrayContaining([expect.objectContaining({ action: 'inventory.missing.settled' })]),
    );
    await kit.expectBooksToAgree(variantId);
  });

  it('works for a product that was deleted since, and its books still agree', async () => {
    const { id, variantId } = await kit.missingAfter('Deleted since');
    await kit.sql('UPDATE product_variant SET "deletedAt" = now() WHERE id = $1', [variantId]);

    await kit.settled(id, { outcome: 'restock' });

    expect(await kit.figuresOf(id)).toEqual({ restocked: 2, damaged: 0, missing: 1, writtenOff: 0 });
    expect((await kit.levelOf(variantId)).onHand).toBe(4);
    await kit.expectBooksToAgree(variantId);
  });

  it('two awaited, one arrives, the other found a week later: it is told once, and nothing is out any more', async () => {
    const { id, order, returnId, variantId } = await kit.missingAfter('Found a week later', { sent: 2 });
    await kit.sql(`UPDATE goods_back SET "missingSince" = "missingSince" - interval '7 days' WHERE id = $1`, [id]);
    const open = await kit.settledAt(order);
    const key = randomUUID();

    const answers = [await kit.settled(id, { seen: 1 }, key), await kit.settled(id, { seen: 1 }, key)];

    expect(answers).toEqual([
      { id, missing: 0, writtenOff: 0 },
      { id, missing: 0, writtenOff: 0 },
    ]);
    expect(await kit.eventsOf(order)).toMatchObject([{ returnId, codOrderId: order.codOrderId, variantId }]);
    expect(await kit.figuresOf(id)).toEqual({ restocked: 2, damaged: 0, missing: 0, writtenOff: 0 });
    expect([open, await kit.settledAt(order)]).toEqual([null, expect.any(Date)]);
    expect((await kit.levelOf(variantId)).onHand).toBe(5);
  });

  it('nothing is out any more once the last missing unit is written off, and it can still be found later', async () => {
    const { id, order, variantId } = await kit.missingAfter('Written off, then found');
    await kit.settled(id, { outcome: 'written-off', quantity: 2 });
    const closed = await kit.settledAt(order);

    const left = await kit.settled(id, { from: 'written-off', outcome: 'damaged', seen: 2 });
    await kit.settled(id, { from: 'written-off', seen: 1 });

    expect(closed).toEqual(expect.any(Date));
    expect(left).toEqual({ id, missing: 0, writtenOff: 1 });
    expect(await kit.figuresOf(id)).toEqual({ restocked: 2, damaged: 1, missing: 0, writtenOff: 0 });
    expect(await kit.eventsOf(order)).toHaveLength(3);
    expect(await kit.settledAt(order)).toEqual(expect.any(Date));
    await kit.expectBooksToAgree(variantId);
  });

  it('is refused for more than is open, another count than was seen, or the same state, and writes nothing', async () => {
    const { id } = await kit.missingAfter('Refused');
    const closed = await stock.located();
    await stock.closeLocation(closed);
    const before = await stock.writtenIn(kit.a());

    const answers = [
      await kit.ask(id, { quantity: 3 }),
      await kit.ask(id, { quantity: 3, seen: 3 }),
      await kit.ask(id, { seen: 1 }),
      await kit.ask(id, { from: 'written-off', outcome: 'written-off' }),
      await kit.ask(id, { from: 'written-off', seen: 1 }),
      await kit.ask(id, { outcome: 'damaged', locationId: closed }),
      await kit.ask(id, { locationId: closed }),
      await kit.ask(id, { locationId: '9007199254740881' }),
      await kit.ask('not-an-id'),
    ];

    expect(answers.map(codeOf)).toEqual([
      [422, 'inventory.invalid-input'],
      [409, 'inventory.missing-changed'],
      [409, 'inventory.missing-changed'],
      [422, 'inventory.invalid-input'],
      [409, 'inventory.missing-changed'],
      [422, 'inventory.invalid-input'],
      [409, 'inventory.location-closed'],
      [404, 'inventory.location-not-found'],
      [404, 'inventory.missing-not-found'],
    ]);
    expect(await stock.writtenIn(kit.a())).toEqual(before);
  });

  it('of a product nobody counts changes the figures and is told, without a movement', async () => {
    const { id, variantId, itemId, order } = await kit.missingAfter('No longer counted');
    await stock.stop(itemId);
    const history = await kit.historyOf(order);

    await kit.settled(id);

    expect(await kit.figuresOf(id)).toEqual({ restocked: 2, damaged: 0, missing: 1, writtenOff: 0 });
    expect(await kit.eventsOf(order)).toHaveLength(1);
    expect(await kit.historyOf(order)).toEqual(history);
    expect(
      await kit.sql('SELECT "isCounted", "locationId" FROM missing_settlement WHERE "variantId" = $1', [variantId]),
    ).toEqual([{ isCounted: false, locationId: null }]);
  });

  it('puts found units back once when a cancelled shipment had put them on the shelf before the return', async () => {
    const { variantId } = await kit.counted('Cancelled, came back short');
    const order = await kit.ordered(variantId, 2);
    const { parcelId } = await kit.takenOver(kit.cancelOrder, order);
    await kit.consume(order);
    await kit.hear(parcelId, 'returned');
    const returnId = await kit.cameBack(order, 2, { arrived: 1 });
    const whileMissing = (await kit.levelOf(variantId)).onHand;

    await kit.settled(await kit.idOf(returnId), { seen: 1 });

    expect([whileMissing, (await kit.levelOf(variantId)).onHand]).toEqual([4, 5]);
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['where its parcel left from', 'open', 1],
    ['in the default location once that one is closed', 'closed', 0],
  ] as const)('puts a unit found for an archived store back %s', async (_where, depotIs, atDepot) => {
    const [first, second] = kit.a().stores;
    const { variantId } = await kit.counted(`Found after the store closed, ${depotIs}`);
    const [main, depot] = [await places.defaultId(), await places.depotWith(variantId, 3)];
    const order = await kit.ordered(variantId, 3);
    const parcelId = await places.sent(order, depot);
    await kit.consume(order);
    await kit.hear(parcelId, 'returned', { source: 'staff', actorId: 1 });
    const id = await kit.idOf(await kit.cameBack(order, 3, { arrived: 1, locationId: main }));
    await stock.asOwnerOf(kit.a());
    if (depotIs === 'closed') expect((await stock.closeLocation(depot)).status).toBeLessThan(300);
    const [onHand, { [main]: atMain = 0 }] = [(await kit.levelOf(variantId)).onHand, await places.placesOf(variantId)];

    await kit.whileArchived(first, async () => {
      await stock.asOwnerOf(kit.a(), second);
      await kit.settled(id, { storeId: toSnowflake(first.id) });
    });
    await stock.asOwnerOf(kit.a());

    expect(await kit.lastMoveOf(order)).toMatchObject({
      ...{ reason: 'missing_found', quantity: 1, locationId: atDepot === 1 ? depot : main },
    });
    expect((await kit.levelOf(variantId)).onHand).toBe(onHand + 1);
    expect(await places.placesOf(variantId)).toEqual({
      ...{ [main]: atMain + 1 - atDepot },
      ...(atDepot === 1 ? { [depot]: 1 } : {}),
    });
    await kit.expectBooksToAgree(variantId);
  });

  describe('at the same moment', () => {
    it('sent twice counts once, and both are answered', async () => {
      const { id, order, variantId } = await kit.missingAfter('Sent twice');
      const key = randomUUID();
      const send = () => kit.ask(id, {}, key);

      const answers = await kit.whileHeld(LOCK_LEVEL_SQL, variantId, [send, send]);

      expect(answers).toMatchObject([{ value: { status: 200 } }, { value: { status: 200 } }]);
      expect(await kit.figuresOf(id)).toEqual({ restocked: 2, damaged: 0, missing: 1, writtenOff: 0 });
      expect(await kit.eventsOf(order)).toHaveLength(1);
      expect((await kit.levelOf(variantId)).onHand).toBe(4);
    });

    it('two members settle the same units: the second one saw another count', async () => {
      const { id, order, variantId } = await kit.missingAfter('Settled by two');

      const answers = await kit.whileHeld(LOCK_LEVEL_SQL, variantId, [
        () => kit.ask(id, { quantity: 2 }),
        () => kit.ask(id, { outcome: 'written-off', quantity: 2 }),
      ]);

      const codes = answers.map((answer) =>
        answer.status === 'fulfilled' ? codeOf(answer.value) : String(answer.reason),
      );
      expect(codes).toEqual([
        [200, undefined],
        [409, 'inventory.missing-changed'],
      ]);
      expect(await kit.figuresOf(id)).toEqual({ restocked: 3, damaged: 0, missing: 0, writtenOff: 0 });
      expect(await kit.eventsOf(order)).toHaveLength(1);
      await kit.expectBooksToAgree(variantId);
    });
  });
});
