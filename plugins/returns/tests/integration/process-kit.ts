import { RETURN_ROUTES as R, type ReturnLine, returnProcessedPayloadSchema } from '@cod/shared';
import { expect } from 'vitest';
import { pathOf } from '../../../carriers/tests/integration/carriers-kit';
import type { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';

type Outcome = 'restock' | 'damaged';

/** The processing routes as the signed-in member, and everything processing writes. */
export function processKit({ api }: ReturnType<typeof dispatchKit>) {
  /** Processes return `returnId`: what arrived, by variant, and how much of it is damaged. */
  const processReturn = (
    returnId: string,
    body: { products: readonly object[]; notes?: string; locationId?: string },
  ) => api().rest('POST', pathOf(R.process, returnId), body);
  const processAll = (ids: readonly string[], outcome: Outcome | 'burn') =>
    api().rest('POST', R.bulk, { ids, outcome });

  /** The payloads of the order's `return.processed` events, as stored, oldest first. */
  const rawEventsOf = async (codOrderId: string): Promise<unknown[]> => {
    const rows = await api().sql<{ payload: unknown }>(
      `SELECT payload FROM outbox_event WHERE topic = 'return.processed' AND "aggregateId" = $1 ORDER BY id`,
      [codOrderId],
    );
    return rows.map(({ payload }) => payload);
  };
  /** The same as a consumer reads them. */
  const processedEventsOf = async (codOrderId: string) =>
    (await rawEventsOf(codOrderId)).map((payload) => returnProcessedPayloadSchema.parse(payload));

  /** Where the units of return `returnId` went, as stored. */
  const storedLinesOf = (returnId: string): Promise<ReturnLine[]> =>
    api().sql<ReturnLine>(
      `SELECT "productId"::text AS "productId", "variantId"::text AS "variantId", "restockQty", "damagedQty", "missingQty"
       FROM return_record_line WHERE "returnId" = $1 ORDER BY id`,
      [returnId],
    );
  const commentsOf = (codOrderId: string) =>
    api().sql<{ authorId: number; body: string }>(
      'SELECT "authorId", body FROM order_comment WHERE "codOrderId" = $1 ORDER BY id',
      [codOrderId],
    );
  /** Fills the order with `count` comments, for one test of a suite: their ids are 1 to `count`. */
  const fillComments = (codOrderId: string, count: number) =>
    api().sql(
      `INSERT INTO order_comment ("id", "businessId", "storeId", "codOrderId", "authorId", "body", "createdAt")
       SELECT n, o."businessId", o."storeId", o.id, 1, 'x', now()
       FROM cod_order o, generate_series(1, $2::int) n WHERE o.id = $1`,
      [codOrderId, count],
    );
  const summariesOf = async (codOrderId: string): Promise<string[]> =>
    (
      await api().sql<{ summary: string }>('SELECT summary FROM activity_log WHERE "entityId" = $1 ORDER BY id', [
        codOrderId,
      ])
    ).map(({ summary }) => summary);

  /** Every row processing may write for the order: two equal answers mean nothing was written between them. */
  const writtenFor = async (codOrderId: string) => ({
    returns: await api().sql('SELECT * FROM return_record WHERE "codOrderId" = $1 ORDER BY id', [codOrderId]),
    lines: await api().sql(
      `SELECT l.* FROM return_record_line l JOIN return_record r ON r.id = l."returnId"
       WHERE r."codOrderId" = $1 ORDER BY l.id`,
      [codOrderId],
    ),
    comments: await commentsOf(codOrderId),
    timeline: await api().sql('SELECT id, kind FROM order_event WHERE "codOrderId" = $1 ORDER BY id', [codOrderId]),
    activity: await summariesOf(codOrderId),
    events: await rawEventsOf(codOrderId),
  });

  /** The product and variant of the order's first line. */
  const goodsOf = async (codOrderId: string): Promise<{ productId: string; variantId: string }> => {
    const [row] = await api().sql<{ productId: string; variantId: string }>(
      `SELECT "productId"::text AS "productId", "variantId"::text AS "variantId" FROM cod_order_item
       WHERE "codOrderId" = $1 ORDER BY id LIMIT 1`,
      [codOrderId],
    );
    if (row === undefined) throw new Error('the order has no line');
    return row;
  };

  const cameBack = async (returnId: string | null, totalQuantity: number, codOrderId: string) => {
    const products = [{ ...(await goodsOf(codOrderId)), totalQuantity, damageQuantity: 0 }];
    const answer = await processReturn(returnId ?? '', { products });
    expect(answer.status, answer.text).toBe(200);
  };
  return {
    ...{ processReturn, processAll, rawEventsOf, processedEventsOf, storedLinesOf, commentsOf, fillComments },
    ...{ summariesOf, writtenFor, goodsOf, cameBack },
  };
}

/** The status and the code of an answer. */
export const codeOf = ({ status, body }: { status: number; body: Record<string, unknown> }) => [status, body['code']];
