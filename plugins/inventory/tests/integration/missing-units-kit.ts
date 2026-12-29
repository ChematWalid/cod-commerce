import { returnMissingSettledPayloadSchema, type SettleMissingBody } from '@cod/shared';
import { expect } from 'vitest';
import type { RestAnswer } from '../../../carriers/tests/integration/carriers-kit';
import type { ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import type { orderStockKit } from './order-stock-kit';
import type { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';

export type Settlement = Partial<Omit<SettleMissingBody, 'locationId'>> & { readonly locationId?: string };

export interface MissingUnits {
  readonly id: string;
  readonly variantId: string;
  readonly itemId: string;
  readonly order: ConfirmedOrder;
  readonly parcelId: string;
  readonly returnId: string;
}

const BY_STAFF = { source: 'staff', actorId: 1 } as const;

export const codeOf = ({ status, body }: RestAnswer) => [status, body['code']];

export function missingUnitsKit(
  dispatching: ReturnType<typeof dispatchKit>,
  goods: ReturnType<typeof orderStockKit>,
  returns: ReturnType<typeof returnStockKit>,
) {
  const stock = stockApiKit(dispatching);

  const openOf = async ({ codOrderId }: ConfirmedOrder): Promise<string> => {
    const [row] = await goods.sql<{ id: string }>('SELECT id::text AS id FROM goods_back WHERE "codOrderId" = $1', [
      codOrderId,
    ]);
    if (row === undefined) throw new Error('nothing of the order came back');
    return row.id;
  };

  const missingAfter = async (
    title: string,
    {
      sent = 3,
      arrived = 1,
      end = 'returned',
    }: { sent?: number; arrived?: number; end?: 'returned' | 'delivered' } = {},
  ): Promise<MissingUnits> => {
    const { variantId, itemId } = await goods.counted(title);
    const { order, parcelId } = await returns.sentAndHeard(variantId, sent);
    await goods.hear(parcelId, end, BY_STAFF);
    const returnId = await returns.cameBack(order, sent, { arrived });
    return { id: await openOf(order), variantId, itemId, order, parcelId, returnId };
  };

  const ask = (id: string, change: Settlement = {}, key?: string): Promise<RestAnswer> =>
    stock.settleMissing(id, { from: 'missing', outcome: 'restock', quantity: 1, seen: 2, ...change }, key);
  const settled = async (id: string, change: Settlement = {}, key?: string): Promise<Record<string, unknown>> => {
    const answer = await ask(id, change, key);
    expect(answer.status, answer.text).toBe(200);
    return answer.body;
  };

  const figuresOf = async (id: string) =>
    (
      await goods.sql(
        `SELECT "restockedQty" AS restocked, "damagedQty" AS damaged, "missingQty" AS missing,
           "writtenOffQty" AS "writtenOff" FROM goods_back WHERE id = $1`,
        [id],
      )
    )[0];
  const eventsOf = async ({ codOrderId }: ConfirmedOrder) =>
    (
      await goods.sql<{ payload: unknown }>(
        `SELECT payload FROM outbox_event WHERE topic = 'return.missing_settled' AND "aggregateId" = $1 ORDER BY id`,
        [codOrderId],
      )
    ).map(({ payload }) => returnMissingSettledPayloadSchema.parse(payload));
  const settledAt = async (order: ConfirmedOrder): Promise<unknown> =>
    (await dispatching.orderRowOf(order))['goodsSettledAt'];
  const lastMoveOf = async ({ codOrderId }: ConfirmedOrder) =>
    (
      await goods.sql<Record<string, unknown>>(
        `SELECT reason, bucket, direction, quantity, "unitCost", note, "returnId"::text AS "returnId",
           "parcelId"::text AS "parcelId", "locationId"::text AS "locationId"
         FROM inventory_movement WHERE "codOrderId" = $1 ORDER BY "recordedAt" DESC, id DESC LIMIT 1`,
        [codOrderId],
      )
    )[0];
  const movesOfReversal = async (order: ConfirmedOrder) =>
    (
      await goods.sql<{ bucket: string; direction: string; quantity: number }>(
        `SELECT bucket, direction, quantity FROM inventory_movement
         WHERE "codOrderId" = $1 AND reason = 'return_reversed' ORDER BY "recordedAt", id`,
        [order.codOrderId],
      )
    ).map(({ bucket, direction, quantity }) => [bucket, direction, quantity]);

  return {
    ...{ stock, openOf, missingAfter, ask, settled, figuresOf },
    ...{ eventsOf, settledAt, lastMoveOf, movesOfReversal },
  };
}
