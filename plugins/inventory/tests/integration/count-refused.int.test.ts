import { withoutGenerated } from '@cod/testing';
import type { PermissionKey, StockCountView } from '@cod/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { OpenShipmentsQuery } from '../../infrastructure/open-shipments.query';
import { LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { foundCountKit } from './found-count-kit';
import { orderStockSuite } from './order-stock-kit';
import { packStockKit } from './pack-stock-kit';
import { stockReadsKit } from './stock-reads-kit';
import { stockSheetKit } from './stock-sheet-kit';

const suite = orderStockSuite(474);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const counting = foundCountKit(suite, dispatching, orders);
const { kit, doubts, stock, unconfirmed, onShelf, count, countTold } = counting;
const { tenOnTheShelf, neverSent, saidShipped, expectShelf } = counting;
const { twoPacksAndAShirt } = packStockKit(suite, orders, kit);
const reads = stockReadsKit(dispatching);
const sheets = stockSheetKit(suite, dispatching);

const COUNT = { reason: 'stock_count' } as const;
const LOCK_ORIGIN_SQL = 'SELECT 1 FROM parcel_origin WHERE "parcelId" = $1 FOR UPDATE';
const numberOf = async (order: ConfirmedOrder) => String((await dispatching.orderRowOf(order))['orderNumber']);
const answersTo = async (itemId: string, isCounted: boolean) =>
  (await stock.questionsOf(itemId)).map(({ shipmentId }) => ({ shipmentId, isCounted }));

afterEach(() => stock.asOwnerOf(kit.a()));

describe('a count that is refused', { timeout: TEST_TIMEOUT_MS }, () => {
  it('without an answer, with what is asked and the number, and nothing is written', async () => {
    const lost = await tenOnTheShelf('No answer', false);
    const before = await stock.writtenIn(kit.a());

    const refused = await stock.adjust(lost.itemId, { ...COUNT, delta: 2 });

    const asked = { shipmentId: expect.any(String) as string, units: 2, orderNumber: await numberOf(lost.order) };
    expect([refused.status, refused.body['code']]).toEqual([409, 'inventory.count-unanswered']);
    expect(refused.body['count']).toMatchObject({ questions: [asked], awaitingPickup: 0, onHand: 8 });
    expect((await stock.countOf(lost.itemId)).body).toEqual(refused.body['count']);
    expect(await stock.writtenIn(kit.a())).toEqual(before);
  });

  it.each([
    ['yes', 2, true],
    ['no', 0, false],
  ] as const)('with a "%s" for units that came back meanwhile', async (answer, delta, isCounted) => {
    const lost = await tenOnTheShelf(`Came back before the ${answer}`, false);
    const shipments = await answersTo(lost.itemId, isCounted);
    await neverSent(lost);
    const before = await stock.writtenIn(kit.a());

    const refused = await stock.adjust(lost.itemId, { ...COUNT, delta, shipments });

    expect([refused.status, refused.body['code']]).toEqual([409, 'inventory.count-changed']);
    expect(refused.body['count']).toEqual({ questions: [], awaitingPickup: 0, onHand: 10 });
    expect(await stock.writtenIn(kit.a())).toEqual(before);
    await expectShelf(lost, 10);
  });

  it('for a shipment of another business exactly like one that does not exist', async () => {
    const lost = await tenOnTheShelf('Of business A', false);
    const shipments = await answersTo(lost.itemId, true);
    await stock.asOwnerOf(kit.b());
    const { variantId } = await stock.productOf('Of business B');
    const { id } = await stock.counted({ variantId, quantity: 4 });
    const before = [await stock.writtenIn(kit.a()), await stock.writtenIn(kit.b())];

    const foreign = await stock.adjust(id, { ...COUNT, delta: 0, shipments });
    const unknown = await stock.adjust(id, {
      ...COUNT,
      delta: 0,
      shipments: [{ shipmentId: '999999991', isCounted: true }],
    });

    expect([await stock.questionsOf(id), foreign.status]).toEqual([[], 409]);
    expect(foreign.body).toEqual(unknown.body);
    expect([await stock.writtenIn(kit.a()), await stock.writtenIn(kit.b())]).toEqual(before);
  });

  it.each([
    ['the count', ['count', 'answer'], [200, 200]],
    ['the answer', ['answer', 'count'], [200, 409]],
  ] as const)('or not, as the answer comes first: 10 either way, %s first', async (first, turns, answered) => {
    const lost = await tenOnTheShelf(`Counted while answered, ${first}`, false);
    const shipments = await answersTo(lost.itemId, true);
    const sides = {
      count: async () => (await stock.adjust(lost.itemId, { ...COUNT, delta: 2, shipments })).status,
      answer: async () => (await doubts.settle(lost.order, { parcelId: lost.parcelId, answer: 'neverSent' })).status,
    };

    const finished = await kit.whileHeld(
      LOCK_LEVEL_SQL,
      lost.variantId,
      turns.map((turn) => sides[turn]),
    );

    expect(finished).toEqual(answered.map((value) => ({ status: 'fulfilled', value })));
    await expectShelf(lost, 10);
  });
});

describe('what may change while the dialog is open', { timeout: TEST_TIMEOUT_MS }, () => {
  it('still has its question when the answer comes between the two reads', async () => {
    const lost = await tenOnTheShelf('Answered between the reads', false);
    const query = suite.app.get(OpenShipmentsQuery);
    const read = query.openOrAnswered.bind(query);
    const reading = vi.spyOn(query, 'openOrAnswered').mockImplementationOnce(async (...of) => {
      const open = await read(...of);
      await neverSent(lost);
      return open;
    });

    const asked = (await stock.countOf(lost.itemId)).body as unknown as StockCountView;
    reading.mockRestore();

    expect(asked).toMatchObject({ questions: [{ units: 2 }], onHand: 10 });
  });

  it('a parcel that left still takes its "yes": 8', async () => {
    const lost = await tenOnTheShelf('Left while counting', false);
    const shipments = await answersTo(lost.itemId, true);
    await saidShipped(lost);

    await count(lost.itemId, 2, { shipments });

    await expectShelf(lost, 8);
  });

  it('a sale of 2 is no reason to refuse: 6', async () => {
    const lost = await tenOnTheShelf('Sold while counting', false);
    const shipments = await answersTo(lost.itemId, true);
    const other = await kit.ordered(lost.variantId);
    await kit.handed(other);
    await kit.consume(other);

    await count(lost.itemId, 2, { shipments });

    expect(await onShelf(lost.variantId)).toBe(6);
  });
});

describe('the products of one parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  const packsInDoubt = async (title: string) => {
    const { shirt, cap, order } = await twoPacksAndAShirt(title);
    const { parcelId } = await unconfirmed(false, order);
    const items = await kit.sql<{ id: string; variantId: string }>(
      `SELECT id::text AS id, "variantId"::text AS "variantId" FROM inventory_item WHERE "variantId" = ANY($1::int[])`,
      [[shirt, cap]],
    );
    const itemOf = (variantId: string) => items.find((item) => item.variantId === variantId)?.id ?? '';
    return { shirt, cap, order, parcelId, itemOf };
  };

  it('may be counted at the same moment, and both counts are remembered', async () => {
    const { shirt, cap, parcelId, itemOf } = await packsInDoubt('Counted together');
    const counts = [() => countTold(itemOf(shirt), 3, true), () => countTold(itemOf(cap), 2, true)];

    const finished = await kit.whileHeld(LOCK_ORIGIN_SQL, parcelId, counts);

    const [row] = await kit.sql<{ outs: unknown }>('SELECT outs FROM parcel_origin WHERE "parcelId" = $1', [parcelId]);
    expect(finished.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
    expect(row?.outs).toMatchObject([{ countedInAt: { [shirt]: 1, [cap]: 1 } }]);
  });

  it.each([
    ['never sent', neverSent, 5, 5],
    ['sent', saidShipped, 2, 3],
  ] as const)('are right each by itself when one was counted, %s', async (title, answered, shirts, caps) => {
    const { shirt, cap, order, parcelId, itemOf } = await packsInDoubt(`One counted, ${title}`);
    await countTold(itemOf(shirt), 3, true);

    await answered({ order, parcelId, variantId: shirt, itemId: itemOf(shirt) });
    await kit.consume(order);

    expect([await onShelf(shirt), await onShelf(cap)]).toEqual([shirts, caps]);
    for (const id of [shirt, cap]) await kit.expectBooksToAgree(id);
  });
});

describe('what is told of units in doubt', { timeout: TEST_TIMEOUT_MS }, () => {
  const COUNTER: readonly PermissionKey[] = ['inventory.stock.adjust'];

  it('leaves the row of a stock file out and names the order, and the other rows are applied', async () => {
    const lost = await tenOnTheShelf('In a file', false);
    const other = await kit.counted('Beside it in the file');
    const rows = [`${lost.variantId},,10,,`, `${other.variantId},,4,,`];
    const { importId } = await sheets.uploaded('variant_id,sku,quantity,low_quantity,price', ...rows);

    const preview = await sheets.previewed(importId);
    const { appliedCount } = await sheets.confirmed(importId, preview);

    expect(preview.problems).toMatchObject([
      { row: 2, problem: 'order-unconfirmed', orderNumber: await numberOf(lost.order) },
    ]);
    expect([appliedCount, await onShelf(lost.variantId), await onShelf(other.variantId)]).toEqual([1, 8, 4]);
  });

  it('is no order to a member who may not open it, and no number without the key', async () => {
    const lost = await tenOnTheShelf('Hidden order', false);
    const number = await numberOf(lost.order);
    await dispatching.api().asMember(kit.a(), COUNTER);

    const asked = await stock.countOf(lost.itemId);

    const box = {
      units: 2,
      orderNumber: null,
      packedAt: expect.any(String) as string,
      company: expect.any(String) as string,
    };
    expect(asked.body).toMatchObject({ questions: [box] });
    expect(asked.body).not.toHaveProperty('onHand');
    expect(withoutGenerated(asked.text)).not.toContain(number);
    expect(asked.text).not.toContain(lost.order.codOrderId);
  });

  it('may name a location only for a member who sees them', async () => {
    const lost = await tenOnTheShelf('Named location', false);
    const shop = await stock.located({ name: `Shop ${lost.variantId}` });
    await dispatching.api().asMember(kit.a(), COUNTER);

    expect((await stock.countOf(lost.itemId, { locationId: shop })).status).toBe(403);
  });

  it('stays in the history of the count, without the order a member may not open', async () => {
    const lost = await tenOnTheShelf('In the history', false);
    await countTold(lost.itemId, 2, true);
    const told = async () =>
      (await reads.history({ variantId: lost.variantId })).items.find(({ reason }) => reason === 'stock_count');

    const seen = await told();
    await dispatching.api().asMember(kit.a(), ['inventory.stock.view']);

    const order = { id: lost.order.codOrderId, orderNumber: await numberOf(lost.order) };
    expect(seen).toMatchObject({ kind: 'counted', countedShipments: [{ order, units: 2, isCounted: true }] });
    expect((await told())?.countedShipments).toEqual([{ order: null, units: 2, isCounted: true }]);
  });

  it('counts the confirmed units that still wait for the carrier', async () => {
    const { variantId, itemId } = await kit.counted('Waits for pickup');
    const parcelId = await kit.handed(await kit.ordered(variantId));
    const waiting = (await stock.countOf(itemId)).body['awaitingPickup'];

    await kit.sql(`UPDATE parcel SET "trackingStatus" = 'in-transit' WHERE id = $1`, [parcelId]);

    expect([waiting, (await stock.countOf(itemId)).body['awaitingPickup']]).toEqual([2, 0]);
  });
});
