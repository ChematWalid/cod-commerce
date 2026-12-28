import type { ParcelEnd } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { atCarrierOf, type SentGoods } from '../../domain/at-carrier';
import { INVENTORY_TOTALS_SQL } from '../../infrastructure/inventory-totals.reader';
import { MAY_BE_AT_CARRIER } from '../../infrastructure/sent-goods.sql';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(938);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };

const EVERY_ORDER = `o.status <> 'Cancelled' AND o."lostAt" IS NULL`;
const UNFILTERED = INVENTORY_TOTALS_SQL.replace(MAY_BE_AT_CARRIER, EVERY_ORDER).replace(
  'AND o."goodsSettledAt" IS NULL',
  '',
);

interface Sent extends SentGoods {
  readonly orders: number;
}

describe('the orders the stock totals read', { timeout: TEST_TIMEOUT_MS }, () => {
  const settledAt = async (order: ConfirmedOrder) => (await dispatching.orderRowOf(order))['goodsSettledAt'];
  const isIndexed = async ({ codOrderId }: ConfirmedOrder): Promise<boolean> =>
    (await kit.sql(`SELECT 1 FROM cod_order o WHERE o.id = $1 AND ${MAY_BE_AT_CARRIER}`, [codOrderId])).length > 0;
  const atCarrierBy = async (statement: string): Promise<number> => {
    const [row] = await kit.sql<{ sent: Sent[] }>(statement, [kit.a().businessId, null]);
    return (row?.sent ?? []).reduce((sum, alike) => sum + alike.orders * atCarrierOf({ ...alike, lostAt: null }), 0);
  };
  const expectSameWithout = async () => {
    const total = await kit.atCarrier();
    expect([await atCarrierBy(INVENTORY_TOTALS_SQL), await atCarrierBy(UNFILTERED)]).toEqual([total, total]);
  };
  const ended = async (name: string, end: ParcelEnd) => {
    const { variantId } = await kit.counted(name);
    const made = await kit.sentAndHeard(variantId, 3);
    if (end === 'lost') await kit.markLost(made.parcelId);
    else await kit.hear(made.parcelId, end, { source: 'staff', actorId: 1 });
    await kit.consume(made.order);
    return made;
  };
  const returned = async (name: string, arrived: number, damaged = 0) => {
    const { order } = await ended(name, 'returned');
    const returnId = await kit.cameBack(order, 3, { arrived, damaged });
    return { order, returnId };
  };

  it('are those with goods at a carrier, and the totals are the same as over all orders, in every state', async () => {
    const { variantId } = await kit.counted('Every state');
    const confirmed = await kit.ordered(variantId, 1);
    const scheduled = await kit.ordered(variantId, 1);
    await kit.sql(`UPDATE cod_order SET status = 'Scheduled' WHERE id = $1`, [scheduled.codOrderId]);
    const { order: travelling } = await kit.sentAndHeard(variantId, 1);
    const { order: delivered } = await ended('Delivered', 'delivered');
    const { order: lost } = await ended('Lost', 'lost');
    const { order: waiting } = await ended('Waiting for its return', 'returned');
    const { order: whole } = await returned('Whole', 3, 1);
    const { order: short } = await returned('One missing', 2);

    const states = { confirmed, scheduled, travelling, delivered, lost, waiting, whole, short };
    const indexed: string[] = [];
    for (const [name, order] of Object.entries(states)) if (await isIndexed(order)) indexed.push(name);

    expect(indexed).toEqual(['confirmed', 'travelling', 'waiting', 'short']);
    expect([await settledAt(lost), await settledAt(whole)]).toEqual([expect.any(Date), expect.any(Date)]);
    expect([await settledAt(waiting), await settledAt(short), await settledAt(delivered)]).toEqual([null, null, null]);
    await expectSameWithout();
  });

  it('come back once a correction opens them again, and leave when it ends them another way', async () => {
    const { order, returnId } = await returned('Settled, then on its way', 3);
    const settled = await settledAt(order);

    await kit.correctEnd(order, 'on_the_way', { reverseReturnIds: [returnId] });
    const atOnce = await settledAt(order);
    await kit.consume(order);

    expect([settled, atOnce, await settledAt(order)]).toEqual([expect.any(Date), null, null]);
    expect(await isIndexed(order)).toBe(true);
    await expectSameWithout();
    const { parcelId } = (
      await kit.sql<{ parcelId: string }>(`SELECT id::text AS "parcelId" FROM parcel WHERE "codOrderId" = $1`, [
        order.codOrderId,
      ])
    )[0] ?? { parcelId: '' };
    await kit.markLost(parcelId);
    await kit.consume(order);
    expect(await settledAt(order)).toEqual(expect.any(Date));
    await expectSameWithout();
  });

  it("stay open when business B asks to process A's return", async () => {
    const { order } = await ended('Asked for by B', 'returned');
    const returnId = await kit.opened(order, 3);
    await dispatching.api().asOwner(kit.b());

    const foreign = await kit.askToProcess(order, returnId, { arrived: 3 });
    await dispatching.api().asOwner(kit.a());

    expect(foreign.status).toBe(404);
    expect(await settledAt(order)).toBeNull();
  });
});
