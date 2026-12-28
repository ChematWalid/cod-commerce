import { CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { losing } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { packGoodsKit, packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { labelledItemsOf } from '../../../tracking/tests/integration/label-reads-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(926);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const books = orderStockKit(suite, dispatching, orders);
const kit = { ...books, ...returnStockKit(suite, dispatching, books) };
const stock = stockApiKit(dispatching);
const goods = packGoodsKit(suite);

const named = (text: string): string => expect.stringContaining(text) as string;

describe('the stock of packs that leave', { timeout: TEST_TIMEOUT_MS }, () => {
  const ordered = async (items: Parameters<typeof goods.place>[1]): Promise<ConfirmedOrder> => {
    const store = kit.storeOf(kit.a());
    const codOrderId = await goods.place(store, items);
    const orderId = String((await orders.rowOf(codOrderId))['orderId']);
    await orders.move(store, orderId, 'Confirmed');
    return { codOrderId, orderId, storeId: store.id };
  };
  const packOf = (name: string, ...variantIds: string[]): Promise<string> =>
    goods.packOf(
      kit.storeOf(kit.a()),
      name,
      variantIds.map((variantId) => ({ variantIds: [variantId], quantity: 1 })),
    );
  const twoPacksAndAShirt = async (name: string) => {
    const { variantId: shirt } = await kit.counted(`${name} shirt`);
    const { variantId: cap } = await kit.counted(`${name} cap`, { price: 400 });
    const pack = await packOf(name, shirt, cap);
    const order = await ordered([packLine(pack, [shirt, cap], 2), { variantId: shirt, quantity: 1 }]);
    return { shirt, cap, pack, order };
  };
  const outOf = ({ codOrderId }: ConfirmedOrder) =>
    kit.sql(
      `SELECT "variantId"::text AS "variantId", "outQty", "isCounted", "unitCost" FROM goods_out
       WHERE "codOrderId" = $1 ORDER BY goods_out."variantId"`,
      [codOrderId],
    );
  const journalOf = ({ codOrderId }: ConfirmedOrder) =>
    kit.sql<Record<string, unknown>>(
      `SELECT "variantId"::text AS "variantId", "itemName", reason, quantity, "unitCost" FROM inventory_movement
       WHERE "codOrderId" = $1 ORDER BY "recordedAt", id`,
      [codOrderId],
    );

  it('a dispatched pack lowers each product once and journals each, and an undispatch brings all back', async () => {
    const { shirt, cap, order } = await twoPacksAndAShirt('Sent');
    const before = await kit.totalsOf();

    const parcelId = await kit.handed(order);
    await kit.consume(order);
    await kit.consume(order);
    const sent = {
      out: await outOf(order),
      journal: await journalOf(order),
      costs: await kit.costsOf(order),
      totals: await kit.totalsOf(),
      levels: [await kit.levelOf(shirt), await kit.levelOf(cap)],
    };
    await kit.undispatched(order, parcelId);
    await kit.consume(order);

    expect(sent.out).toEqual([
      { variantId: shirt, outQty: 3, isCounted: true, unitCost: 900 },
      { variantId: cap, outQty: 2, isCounted: true, unitCost: 400 },
    ]);
    const left = [
      { variantId: shirt, itemName: named('Sent shirt'), reason: 'order_dispatched', quantity: 3, unitCost: 900 },
      { variantId: cap, itemName: named('Sent cap'), reason: 'order_dispatched', quantity: 2, unitCost: 400 },
    ];
    expect(sent.journal).toEqual(left);
    expect(sent.costs).toMatchObject([
      { variantId: shirt, dispatchedQty: 3, unitCost: 900 },
      { variantId: cap, dispatchedQty: 2, unitCost: 400 },
    ]);
    expect(sent.totals.atCarrier).toEqual({
      ...before.atCarrier,
      units: before.atCarrier.units + 5,
      value: before.atCarrier.value + 3_500n,
    });
    expect(sent.levels).toEqual([
      { onHand: 2, allocated: 0 },
      { onHand: 3, allocated: 0 },
    ]);
    expect(await journalOf(order)).toEqual([...left, ...left.map((row) => ({ ...row, reason: 'dispatch_cancelled' }))]);
    expect(await outOf(order)).toMatchObject([{ outQty: 0 }, { outQty: 0 }]);
    expect(await kit.totalsOf()).toEqual(before);
    for (const variantId of [shirt, cap]) await kit.expectBooksToAgree(variantId);
    await goods.expectStockMatchesUnits(order.codOrderId);
  });

  it('a lost pack loses the products inside it, by name, and never the pack', async () => {
    const { shirt, cap, order } = await twoPacksAndAShirt('Lost');
    const parcelId = await kit.handed(order);
    await kit.consume(order);

    await kit.markLost(parcelId);
    await kit.consume(order);
    await kit.consume(order);

    expect((await journalOf(order)).filter((moved) => moved['reason'] === 'parcel_lost')).toEqual([
      { variantId: shirt, itemName: named('Lost shirt'), reason: 'parcel_lost', quantity: 3, unitCost: 900 },
      { variantId: cap, itemName: named('Lost cap'), reason: 'parcel_lost', quantity: 2, unitCost: 400 },
    ]);
    for (const variantId of [shirt, cap]) await kit.expectBooksToAgree(variantId);

    await kit.correctEnd(order, 'on_the_way');
    await kit.consume(order);

    expect((await journalOf(order)).filter((moved) => moved['reason'] === 'parcel_lost_reversed')).toMatchObject([
      { variantId: shirt, quantity: 3 },
      { variantId: cap, quantity: 2 },
    ]);
    for (const variantId of [shirt, cap]) await kit.expectBooksToAgree(variantId);
  });

  it("the carrier is told the products, and the label lists them under the pack's name", async () => {
    const { shirt, cap, order } = await twoPacksAndAShirt('Labelled');

    await kit.handed(order);

    expect(fakes.finds.creates.at(-1)?.items).toEqual([
      { variantId: shirt, label: named('Labelled shirt'), quantity: 2 },
      { variantId: cap, label: named('Labelled cap'), quantity: 2 },
      { variantId: shirt, label: named('Labelled shirt'), quantity: 1 },
    ]);
    const scope = await dispatching.api().scopeOf(kit.a());
    expect(await labelledItemsOf(suite.app, scope, order.codOrderId)).toEqual([
      {
        label: 'Labelled pack',
        quantity: 2,
        components: [
          { label: named('Labelled shirt'), quantity: 2 },
          { label: named('Labelled cap'), quantity: 2 },
        ],
      },
      { label: named('Labelled shirt'), quantity: 1, components: [] },
    ]);
  });

  it('a pack recorded without its products still leaves as itself', async () => {
    const { shirt, cap, pack, order } = await twoPacksAndAShirt('From before');
    await kit.sql(
      `DELETE FROM cod_order_item_component WHERE "itemId" IN (SELECT id FROM cod_order_item WHERE "codOrderId" = $1)`,
      [order.codOrderId],
    );

    await kit.handed(order);
    await kit.consume(order);

    expect(await outOf(order)).toEqual([
      { variantId: shirt, outQty: 3, isCounted: true, unitCost: 900 },
      { variantId: cap, outQty: 2, isCounted: true, unitCost: 400 },
      { variantId: pack, outQty: 2, isCounted: false, unitCost: null },
    ]);
  });

  it('a pack sent, taken back, edited out of the order and cancelled leaves nothing out and nothing of its own', async () => {
    const { shirt, cap, order } = await twoPacksAndAShirt('Taken out');
    const { codOrderId } = order;
    await kit.undispatched(order, await kit.handed(order));

    const body = await orders.bodyOf(codOrderId, [{ variantId: shirt, quantity: 1 }]);
    const { answer } = await orders.editAtPreview(codOrderId, body);
    await kit.cancelOrder(order);
    await kit.consume(order);

    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    const moved = await kit.sql(
      `SELECT "variantId"::text AS id, sum(units)::int AS units FROM goods_move WHERE "codOrderId" = $1
       GROUP BY goods_move."variantId" ORDER BY goods_move."variantId"`,
      [codOrderId],
    );
    expect(moved).toEqual([
      { id: shirt, units: 0 },
      { id: cap, units: 0 },
    ]);
    expect([await outOf(order), await journalOf(order)]).toEqual([[], []]);
    for (const variantId of [shirt, cap]) {
      expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
      await kit.expectBooksToAgree(variantId);
    }
  });

  it('a product is not counted for the first time while a pack that holds it is being sent', async () => {
    const variantId = await kit.aProduct('Being sent shirt');
    const pack = await packOf('Being sent', variantId);
    const order = await ordered([packLine(pack, [variantId])]);
    const parcelId = await dispatching.parcel(order, await dispatching.account('finds'));
    fakes.finds.script.push(losing(new CarrierNoAnswerError()));
    await dispatching.run(parcelId).catch(() => undefined);

    const answer = await stock.batch([{ variantId, quantity: 5 }]);

    expect([answer.status, answer.body['code']]).toEqual([409, 'inventory.order-being-sent']);
  });
});
