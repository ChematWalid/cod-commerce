import {
  type AcceptanceForm,
  collectedCashSql,
  orderAcceptanceChangedPayloadSchema,
  RETURN_ROUTES as R,
} from '@cod/shared';
import { expect } from 'vitest';
import { pathOf } from '../../../carriers/tests/integration/carriers-kit';
import type { ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import type { ChosenUnits } from '../../domain/units';

interface StoredAcceptance {
  readonly status: string;
  readonly total: number;
  readonly acceptedTotal: number | null;
  readonly returnedCash: number | null;
  readonly acceptanceId: string | null;
  readonly acceptanceVersion: string | null;
  readonly cash: number;
}

/** What a buyer kept, said over HTTP as the signed-in member, and everything that writes. */
export function acceptanceKit({ api }: ReturnType<typeof dispatchKit>) {
  const formAnswer = (codOrderId: string) => api().rest('GET', pathOf(R.acceptance, codOrderId));
  const formOf = async (codOrderId: string): Promise<AcceptanceForm> => {
    const answer = await formAnswer(codOrderId);
    expect(answer.status, answer.text).toBe(200);
    return answer.body as unknown as AcceptanceForm;
  };
  const quote = (codOrderId: string, kept: readonly ChosenUnits[]) =>
    api().rest('POST', pathOf(R.acceptanceQuote, codOrderId), { kept });
  const send = (codOrderId: string, body: object) => api().rest('PUT', pathOf(R.acceptance, codOrderId), body);
  const undo = (codOrderId: string, body: object) => api().rest('POST', pathOf(R.acceptanceUndo, codOrderId), body);

  /** Every unit of the order as the form names it, `quantities` of them kept in that order. */
  const keptOf = async (codOrderId: string, ...quantities: number[]): Promise<ChosenUnits[]> =>
    (await formOf(codOrderId)).units.map(({ itemId, componentId, ordered }, at) => ({
      ...{ itemId, componentId, quantity: quantities[at] ?? ordered },
    }));

  /** Records the acceptance; anything but 200 fails the test. */
  const accepted = async (codOrderId: string, body: object) => {
    const answer = await send(codOrderId, { seen: null, ...body });
    expect(answer.status, answer.text).toBe(200);
    return answer.body as { acceptanceId: string; version: string; refusedReturnId: string | null };
  };

  const storedOf = async (codOrderId: string): Promise<StoredAcceptance | undefined> =>
    (
      await api().sql<StoredAcceptance>(
        `SELECT status, total, "acceptedTotal", "returnedCash", "acceptanceId", "acceptanceVersion",
           (${collectedCashSql('o')})::int AS cash
         FROM cod_order o WHERE id = $1`,
        [codOrderId],
      )
    )[0];
  const unitsOf = (codOrderId: string) =>
    api().sql<{ id: string; quantity: number; acceptedQuantity: number | null }>(
      `SELECT COALESCE(c.id, i.id) AS id, COALESCE(c.quantity, i.quantity) AS quantity,
         CASE WHEN c.id IS NULL THEN i."acceptedQuantity" ELSE c."acceptedQuantity" END AS "acceptedQuantity"
       FROM cod_order_item i LEFT JOIN cod_order_item_component c ON c."itemId" = i.id
       WHERE i."codOrderId" = $1 ORDER BY 1`,
      [codOrderId],
    );
  const marksOf = async (codOrderId: string): Promise<[string, number][]> =>
    (
      await api().sql<{ kind: string; refusedQuantity: number }>(
        `SELECT r.kind, i."refusedQuantity" FROM return_record_item i JOIN return_record r ON r.id = i."returnId"
         WHERE r."codOrderId" = $1 AND r.state <> 'void' ORDER BY i.id`,
        [codOrderId],
      )
    ).map(({ kind, refusedQuantity }) => [kind, refusedQuantity]);
  const eventsOf = async (codOrderId: string) =>
    (
      await api().sql<{ payload: unknown }>(
        `SELECT payload FROM outbox_event WHERE topic = 'order.acceptance_changed' AND "aggregateId" = $1 ORDER BY id`,
        [codOrderId],
      )
    ).map(({ payload }) => orderAcceptanceChangedPayloadSchema.parse(payload));
  const saidOf = async (codOrderId: string) =>
    (
      await api().sql<{ payload: Record<string, unknown> }>(
        `SELECT payload FROM order_event WHERE "codOrderId" = $1 AND kind = 'acceptance' ORDER BY id`,
        [codOrderId],
      )
    ).map(({ payload }) => payload);

  /** Two equal answers mean nothing was written between them. */
  const writtenFor = async (codOrderId: string) => ({
    order: await storedOf(codOrderId),
    units: await unitsOf(codOrderId),
    returns: await api().sql(
      `SELECT r.id, r.state, i."itemId", i.quantity, i."refusedQuantity" FROM return_record r
       JOIN return_record_item i ON i."returnId" = r.id WHERE r."codOrderId" = $1 ORDER BY i.id`,
      [codOrderId],
    ),
    events: await eventsOf(codOrderId),
    timeline: await saidOf(codOrderId),
    comments: await api().sql('SELECT id FROM order_comment WHERE "codOrderId" = $1', [codOrderId]),
    activity: await api().sql('SELECT id FROM activity_log WHERE "entityId" = $1 ORDER BY id', [codOrderId]),
  });

  const inCollection = ({ codOrderId }: Pick<ConfirmedOrder, 'codOrderId'>) =>
    api().sql(`UPDATE cod_order SET "payoutState" = 'withdrawn' WHERE id = $1`, [codOrderId]);
  const collectionUndone = ({ codOrderId }: Pick<ConfirmedOrder, 'codOrderId'>) =>
    api().sql(`UPDATE cod_order SET "payoutState" = NULL WHERE id = $1`, [codOrderId]);

  return {
    ...{
      formAnswer,
      formOf,
      quoteOf: quote,
      send,
      undo,
      keptOf,
      accepted,
      storedOf,
      unitsOf,
      marksOf,
      eventsOf,
      saidOf,
    },
    ...{ acceptanceWrites: writtenFor, inCollection, collectionUndone },
  };
}
