import { BUSINESS_TIME_ZONE, dayOf, type ParcelEnd, type PermissionKey, TRACKING_ROUTES as R } from '@cod/shared';
import { expect } from 'vitest';
import { pathOf } from '../../../carriers/tests/integration/carriers-kit';
import type { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { type EndedParcel, parcelEndsKit } from './parcel-ends-kit';

export const CORRECT: readonly PermissionKey[] = [
  ...(['orders.view', 'orders.view-all', 'tracking.view', 'tracking.view-all'] as const),
  'orders.parcels.correct-end',
];

export function correctEndKit(suite: IntakeSuite, kit: ReturnType<typeof dispatchKit>) {
  const ends = parcelEndsKit(suite, kit);
  const sql = (statement: string, parameters: unknown[]) => kit.api().sql(statement, parameters);

  const endedBy = async (made: EndedParcel, source: 'staff' | 'carrier', end: ParcelEnd) => {
    const { parcelId } = made;
    if (end === 'lost') {
      await kit.api().asOwner(suite.fixtures.a);
      const body = { reason: 'Stolen', lostAt: dayOf(new Date(), BUSINESS_TIME_ZONE) };
      const answer = await kit.api().rest('POST', pathOf(R.lost, made.order.codOrderId), body);
      expect(answer.status, answer.text).toBe(201);
      return made;
    }
    const said = source === 'staff' ? { rawStatus: null, actorId: 1 } : { rawStatus: `raw-${end}` };
    await ends.hear(parcelId, { status: end, source, eventKey: `${source}-${end}`, ...said });
    return made;
  };
  /** A parcel seen on its way, then ended. */
  const ended = async (source: 'staff' | 'carrier', end: ParcelEnd) => {
    const made = await ends.dispatched(source === 'staff' ? 'neither' : 'finds');
    await ends.hear(made.parcelId, { status: 'in-transit', eventKey: 'moving' });
    await endedBy(made, source, end);
    await kit.api().asOwner(suite.fixtures.a);
    return made;
  };

  const presentEndOf = async ({ order }: EndedParcel) => String((await kit.orderRowOf(order))['endId']);
  const send = (codOrderId: string, body: object) => kit.api().rest('POST', pathOf(R.correctEnd, codOrderId), body);
  const correct = async (made: EndedParcel, to: string, body: object = {}) =>
    send(made.order.codOrderId, { endId: await presentEndOf(made), to, ...body });
  const detailOf = async ({ order }: EndedParcel) =>
    (await kit.api().rest('GET', pathOf(R.parcel, order.codOrderId))).body;
  const correctionsOf = ({ parcelId }: EndedParcel) =>
    sql('SELECT * FROM parcel_end_correction WHERE "parcelId" = $1 ORDER BY id', [parcelId]);

  const silentFor = ({ parcelId }: EndedParcel, days: number) =>
    sql(`UPDATE parcel SET "lastReportedAt" = now() - $2 * interval '1 day' WHERE id = $1`, [parcelId, days]);

  /** What anyone reads of how the order stands, without times and ids. */
  const standingOf = async (made: EndedParcel) => {
    const row = await kit.orderRowOf(made.order);
    const [order] = await sql('SELECT state FROM "order" WHERE id = $1', [made.order.orderId]);
    const live = `SELECT state, amount FROM payment WHERE "orderId" = $1 AND state NOT IN ('Cancelled', 'Declined')`;
    const { state, trackingStatus, disputedAt } = await kit.rowOf(made.parcelId);
    return {
      ...{ status: row['status'], order: order?.['state'], tracking: row['trackingStatus'] },
      dates: ['deliveredAt', 'returnedAt', 'lostAt', 'endId'].filter((name) => row[name] !== null),
      payments: await sql(live, [made.order.orderId]),
      parcel: { state, trackingStatus, disputedAt },
    };
  };
  const topicsOf = async ({ order }: EndedParcel, topic: string) =>
    (
      await kit
        .api()
        .sql<{ payload: Record<string, unknown> }>(
          'SELECT payload FROM outbox_event WHERE "aggregateId" = $1 AND topic = $2 ORDER BY id',
          [order.codOrderId, topic],
        )
    ).map(({ payload }) => payload);
  const activityOf = ({ order }: EndedParcel) =>
    sql(`SELECT summary FROM activity_log WHERE "entityId" = $1 AND summary = 'Parcel end corrected'`, [
      order.codOrderId,
    ]);

  return {
    ...ends,
    ...{
      endedBy,
      ended,
      presentEndOf,
      send,
      correct,
      detailOf,
      silentFor,
      correctionsOf,
      standingOf,
      topicsOf,
      activityOf,
    },
  };
}
