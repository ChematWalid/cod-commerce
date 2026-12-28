import type { BusinessFixture } from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import { answering } from '../../../carriers/tests/fixtures/dispatching-carrier';
import type { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { parcelsOf } from '../../../carriers/tests/integration/dispatch-parcels';
import { untilSessionsWaitOnALock } from '../../../order-intake/tests/integration/deadlock-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { ApplyParcelEventService, type ParcelEventInput } from '../../index';

const ANY_STATEMENT = '';

export function parcelEndsKit(suite: IntakeSuite, kit: ReturnType<typeof dispatchKit>) {
  const { aParcel } = parcelsOf(kit);

  const dispatched = async (kind: 'finds' | 'neither' = 'finds') => {
    const made = await aParcel(kind, answering({ awaitingValidation: false }));
    await kit.run(made.parcelId);
    return made;
  };
  type Made = Awaited<ReturnType<typeof dispatched>>;

  const hear = async (parcelId: string, event: Partial<ParcelEventInput>, business?: BusinessFixture) =>
    suite.app.get(ApplyParcelEventService).apply(await kit.api().scopeOf(business ?? suite.fixtures.a), {
      parcelId,
      eventKey: `key-${event.status ?? 'raw'}`,
      occurredAt: new Date(),
      status: 'in-transit',
      rawStatus: 'En route',
      source: 'carrier',
      ...event,
    });

  const endsOf = (parcelId: string) =>
    kit.api().sql('SELECT * FROM parcel_end WHERE "parcelId" = $1 ORDER BY id', [parcelId]);
  const orderEndOf = async ({ order }: Made) => (await kit.orderRowOf(order))['endId'];
  const heardEndsOf = async ({ order }: Made) =>
    (
      await kit.api().sql<{ to: string; endId: unknown }>(
        `SELECT payload->>'to' AS "to", payload->'endId' AS "endId" FROM outbox_event
         WHERE topic = 'parcel.status_changed' AND "aggregateId" = $1 ORDER BY id`,
        [order.codOrderId],
      )
    ).map(({ to, endId }) => [to, endId]);

  async function atOnce<T>({ order }: Made, works: readonly (() => Promise<T>)[]): Promise<T[]> {
    const holder = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await holder.startTransaction();
    await holder.query('SELECT 1 FROM "order" WHERE id = $1 FOR UPDATE', [order.orderId]);
    const working: Promise<T>[] = [];
    try {
      for (const work of works) {
        working.push(work());
        await untilSessionsWaitOnALock(suite.app, ANY_STATEMENT, working.length);
      }
    } finally {
      await holder.commitTransaction();
      await holder.release();
    }
    return Promise.all(working);
  }

  const endedByOldVersion = async () => {
    const made = await dispatched();
    await hear(made.parcelId, { status: 'delivered' });
    await kit.api().sql('DELETE FROM parcel_end WHERE "parcelId" = $1', [made.parcelId]);
    await kit.api().sql('UPDATE cod_order SET "endId" = NULL WHERE id = $1', [made.order.codOrderId]);
    return made;
  };

  return { dispatched, hear, endsOf, orderEndOf, heardEndsOf, atOnce, endedByOldVersion };
}

export type EndedParcel = Awaited<ReturnType<ReturnType<typeof parcelEndsKit>['dispatched']>>;
