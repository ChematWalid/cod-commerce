import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { missingUnitsKit } from './missing-units-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(895);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const returns = returnStockKit(suite, dispatching, goods);
const kit = { ...goods, ...returns, ...missingUnitsKit(dispatching, goods, returns) };
const { stock } = kit;

const BOTH_WRITTEN_OFF = { outcome: 'written-off', quantity: 2 } as const;

describe('the losses in the journal after units were written off', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => stock.asOwnerOf(kit.a()));

  const lossOf = async ({ codOrderId }: ConfirmedOrder): Promise<number | undefined> =>
    (
      await kit.sql<{ units: number }>(
        `SELECT COALESCE(sum(CASE direction WHEN 'out' THEN quantity WHEN 'in' THEN -quantity ELSE 0 END), 0)::int
           AS units FROM inventory_movement WHERE "codOrderId" = $1 AND bucket = 'carrier'`,
        [codOrderId],
      )
    )[0]?.units;

  it('are none once both units were found', async () => {
    const { id, order, variantId } = await kit.missingAfter('Both found');
    await kit.settled(id, BOTH_WRITTEN_OFF);
    const whileWrittenOff = await lossOf(order);

    await kit.settled(id, { from: 'written-off', quantity: 2 });

    expect([whileWrittenOff, await lossOf(order)]).toEqual([2, 0]);
    await kit.expectBooksToAgree(variantId);
  });

  it('are none once the return is undone after one was found', async () => {
    const { id, order, returnId, variantId } = await kit.missingAfter('One found, then undone');
    await kit.settled(id, BOTH_WRITTEN_OFF);
    await kit.settled(id, { from: 'written-off' });
    const whileOneIsLost = await lossOf(order);

    await kit.undoReturn(order, returnId);

    expect([whileOneIsLost, await lossOf(order)]).toEqual([1, 0]);
    await kit.expectBooksToAgree(variantId);
  });

  it('are none once the return is undone after counting stopped', async () => {
    const { id, itemId, order, returnId } = await kit.missingAfter('Stopped, then undone');
    await kit.settled(id, BOTH_WRITTEN_OFF);
    await stock.stop(itemId);

    await kit.undoReturn(order, returnId);

    expect(await lossOf(order)).toBe(0);
  });

  it('stay none when units written off while nobody counted are undone after counting started again', async () => {
    const { id, itemId, order, returnId, variantId } = await kit.missingAfter('Uncounted, then undone');
    await stock.stop(itemId);
    await kit.settled(id, BOTH_WRITTEN_OFF);
    const unjournalled = await lossOf(order);
    await stock.counted({ variantId, quantity: 9 });

    await kit.undoReturn(order, returnId);

    expect([unjournalled, await lossOf(order)]).toEqual([0, 0]);
    expect((await kit.levelOf(variantId)).onHand).toBe(9);
  });
});
