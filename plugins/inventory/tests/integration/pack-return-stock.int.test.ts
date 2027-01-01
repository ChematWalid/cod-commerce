import { RETURN_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { codeOf, processKit } from '../../../returns/tests/integration/process-kit';
import { returnsKit } from '../../../returns/tests/integration/returns-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { packStockKit } from './pack-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(928);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const books = orderStockKit(suite, dispatching, orders);
const kit = { ...books, ...returnStockKit(suite, dispatching, books), ...packStockKit(suite, orders, books) };
const returns = returnsKit(suite, dispatching);
const { processReturn } = processKit(dispatching);

const LOCK_ORDER_SQL = 'SELECT o.id FROM "order" o JOIN cod_order c ON c."orderId" = o.id WHERE o.id = $1 FOR UPDATE';

const arrived = (variantId: string, totalQuantity: number, damageQuantity = 0) => ({
  ...{ variantId, totalQuantity, damageQuantity },
});

describe('the products of a returned pack go back to stock', { timeout: TEST_TIMEOUT_MS }, () => {
  const sentAnd = async (name: string, end: 'delivered' | 'returned') => {
    const made = await kit.twoPacksAndAShirt(name);
    const parcelId = await kit.handed(made.order);
    await kit.consume(made.order);
    await kit.hear(parcelId, end, { source: 'staff', actorId: 1 });
    await kit.consume(made.order);
    return made;
  };
  const openedFor = async ({ codOrderId }: ConfirmedOrder, ...units: readonly (readonly [string, number])[]) => {
    const left = (await returns.viewOf(codOrderId)).items;
    const wanted = new Map(units);
    const chosen = left.flatMap(({ itemId, componentId, variantId, left: held }) => {
      const quantity = Math.min(held, wanted.get(variantId) ?? 0);
      wanted.set(variantId, (wanted.get(variantId) ?? 0) - quantity);
      return quantity === 0 ? [] : [{ itemId, componentId, quantity }];
    });
    return returns.opened(codOrderId, ...chosen);
  };
  const processed = async (returnId: string, ...products: ReturnType<typeof arrived>[]): Promise<void> => {
    const answer = await processReturn(returnId, { products });
    expect(answer.status, answer.text).toBe(200);
  };
  const backOf = ({ codOrderId }: ConfirmedOrder) =>
    kit.sql(
      `SELECT "variantId"::text AS "variantId", "restockedQty", "damagedQty", "missingQty" FROM goods_back
       WHERE "codOrderId" = $1 ORDER BY "returnId", goods_back."variantId"`,
      [codOrderId],
    );
  const back = (variantId: string, restockedQty: number, damagedQty = 0, missingQty = 0) => ({
    ...{ variantId, restockedQty, damagedQty, missingQty },
  });
  const returnMovesOf = async (order: ConfirmedOrder) =>
    (await kit.journalOf(order))
      .filter(({ reason }) => String(reason).startsWith('return_'))
      .map(({ variantId, reason, quantity, unitCost }) => [variantId, reason, quantity, unitCost]);
  const onHandOf = async (...variantIds: string[]): Promise<(number | undefined)[]> => {
    const levels: (number | undefined)[] = [];
    for (const variantId of variantIds) {
      levels.push((await kit.levelOf(variantId)).onHand);
      await kit.expectBooksToAgree(variantId);
    }
    return levels;
  };
  const settledAt = async (order: ConfirmedOrder) => (await dispatching.orderRowOf(order))['goodsSettledAt'];

  it('restock, damaged and missing each move the right product, and nothing moves the pack', async () => {
    const { shirt, cap, order } = await sentAnd('Three ways', 'returned');
    const returnId = await openedFor(order, [shirt, 3], [cap, 2]);

    await processed(returnId, arrived(shirt, 2, 1), arrived(cap, 2));

    expect(await backOf(order)).toEqual([back(shirt, 1, 1, 1), back(cap, 2)]);
    expect(await returnMovesOf(order)).toEqual([
      [shirt, 'return_restocked', 1, 900],
      [shirt, 'return_damaged', 1, 900],
      [shirt, 'return_missing', 1, 900],
      [cap, 'return_restocked', 2, 400],
    ]);
    expect(await onHandOf(shirt, cap)).toEqual([3, 5]);
    expect([await kit.damagedOf(shirt), await kit.damagedOf(cap)]).toEqual([1, 0]);
    expect(await kit.outOf(order)).toMatchObject([{ variantId: shirt }, { variantId: cap }]);
    expect(await settledAt(order)).toBeNull();
    await kit.expectLinesMatchUnits(order.codOrderId);
  });

  it('one product comes back alone, and the rest of the pack stays with the buyer', async () => {
    const { shirt, cap, order } = await sentAnd('Only the cap', 'delivered');

    await processed(await openedFor(order, [cap, 1]), arrived(cap, 1));

    expect(await backOf(order)).toEqual([back(cap, 1)]);
    expect(await onHandOf(shirt, cap)).toEqual([2, 4]);
    await kit.expectLinesMatchUnits(order.codOrderId);
  });

  it('the same shirt alone and in a pack, one of two missing: one line of that shirt moves one unit', async () => {
    const { shirt, cap, order } = await sentAnd('Both shirts', 'delivered');
    const { items } = await returns.viewOf(order.codOrderId);
    const shirts = items.filter(({ variantId }) => variantId === shirt);
    const chosen = shirts.map(({ itemId, componentId }) => ({ itemId, componentId, quantity: 1 }));

    await processed(await returns.opened(order.codOrderId, ...chosen), arrived(shirt, 1));

    expect(shirts.map(({ pack }) => pack === null)).toEqual([false, true]);
    expect(await backOf(order)).toEqual([back(shirt, 1, 0, 1)]);
    expect(await onHandOf(shirt, cap)).toEqual([3, 3]);
    await kit.expectLinesMatchUnits(order.codOrderId);
  });

  it('two members process the return at once: one wins, and every product counts once', async () => {
    const { shirt, cap, order } = await sentAnd('Processed at once', 'returned');
    const returnId = await openedFor(order, [shirt, 3], [cap, 2]);
    const process = () => processReturn(returnId, { products: [arrived(shirt, 3), arrived(cap, 2)] });

    const answers = await kit.whileHeld(LOCK_ORDER_SQL, order.orderId, [process, process]);

    const codes = answers.map((answer) =>
      answer.status === 'fulfilled' ? codeOf(answer.value) : String(answer.reason),
    );
    expect(codes.sort()).toEqual([
      [200, undefined],
      [409, C.ALREADY_PROCESSED],
    ]);
    expect(await backOf(order)).toEqual([back(shirt, 3), back(cap, 2)]);
    expect(await onHandOf(shirt, cap)).toEqual([5, 5]);
    await kit.expectLinesMatchUnits(order.codOrderId);
  });

  it('a whole pack that came back settles the goods of its order', async () => {
    const { shirt, cap, order } = await sentAnd('Settled', 'returned');

    await processed(await openedFor(order, [shirt, 3], [cap, 2]), arrived(shirt, 3), arrived(cap, 2));

    expect(await settledAt(order)).toEqual(expect.any(Date));
    expect(await onHandOf(shirt, cap)).toEqual([5, 5]);
    await kit.expectLinesMatchUnits(order.codOrderId);
  });

  it('a corrected end takes back what the return of a pack had moved, product by product', async () => {
    const { shirt, cap, order } = await sentAnd('Reversed', 'returned');
    const returnId = await openedFor(order, [shirt, 3], [cap, 2]);
    await processed(returnId, arrived(shirt, 3, 1), arrived(cap, 2));
    const [settled, before] = [await settledAt(order), await onHandOf(shirt, cap)];

    await kit.correctEnd(order, 'on_the_way', { reverseReturnIds: [returnId] });

    expect([settled, before]).toEqual([expect.any(Date), [4, 5]]);
    expect(await onHandOf(shirt, cap)).toEqual([2, 3]);
    expect([await kit.damagedOf(shirt), await kit.damagedOf(cap)]).toEqual([0, 0]);
    expect(await settledAt(order)).toBeNull();
    await kit.expectLinesMatchUnits(order.codOrderId);
  });

  it('a pack recorded without its products closes its own row and moves no shelf', async () => {
    const { shirt, cap, pack, order } = await kit.twoPacksAndAShirt('From before');
    await kit.sql(
      `DELETE FROM cod_order_item_component WHERE "itemId" IN (SELECT id FROM cod_order_item WHERE "codOrderId" = $1)`,
      [order.codOrderId],
    );
    const parcelId = await kit.handed(order);
    await kit.consume(order);
    await kit.hear(parcelId, 'delivered', { source: 'staff', actorId: 1 });
    const sent = await onHandOf(shirt, cap);

    await processed(await openedFor(order, [pack, 2]), arrived(pack, 2));

    expect(await backOf(order)).toEqual([back(pack, 2)]);
    expect(await returnMovesOf(order)).toEqual([]);
    expect(await onHandOf(shirt, cap)).toEqual(sent);
  });
});
