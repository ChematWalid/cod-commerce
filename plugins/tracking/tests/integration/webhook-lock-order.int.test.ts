import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import { type ParcelStatusEvent, toSnowflake } from '@cod/shared';
import { TransactionalConnection } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { answering } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { untilOneWaitsOnALock } from '../../../order-intake/tests/integration/deadlock-kit';
import { CarrierEventsService, PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';

const suite = dispatchSuite(1017, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const kit = dispatchKit(suite);
const AHEAD = 1n << 40n;
const LOCK_ROW = 'SELECT 1 FROM cod_order WHERE id = $1 FOR UPDATE';

async function withIdsAhead<T>(work: () => Promise<T>): Promise<T> {
  const ids = suite.app.get<SnowflakeIdGeneratorPort>(SNOWFLAKE_ID_GENERATOR);
  const next = ids.next.bind(ids);
  const spy = vi.spyOn(ids, 'next').mockImplementation(() => toSnowflake(String(BigInt(next()) + AHEAD)));
  try {
    return await work();
  } finally {
    spy.mockRestore();
  }
}

async function dispatchedAt(accountId: string) {
  const order = await kit.confirmed();
  const parcelId = await kit.parcel(order, accountId);
  fakes.finds.script.push(answering({ awaitingValidation: false }));
  await kit.run(parcelId);
  const { trackingNumber } = (await kit.rowOf(parcelId)) as { trackingNumber: string };
  return { order, trackingNumber };
}

const deliveredNow = ({ trackingNumber }: { trackingNumber: string }): ParcelStatusEvent => ({
  ...{ trackingNumber, eventKey: `delivered-${trackingNumber}`, status: 'delivered', rawStatus: 'Livré' },
  occurredAt: new Date().toISOString(),
});

describe('a webhook of several orders and a payout that locks them by their own ids (D6336)', () => {
  it(
    'both finish when the own ids and the Vendure ids of the orders run in opposite directions',
    async () => {
      const accountId = await kit.account('finds');
      const olderInVendure = await withIdsAhead(() => dispatchedAt(accountId));
      const newerInVendure = await dispatchedAt(accountId);
      const [low, high] = [newerInVendure.order, olderInVendure.order];
      expect(BigInt(low.codOrderId)).toBeLessThan(BigInt(high.codOrderId));
      expect(Number(low.orderId)).toBeGreaterThan(Number(high.orderId));
      const payout = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
      await payout.startTransaction();
      let heard: Promise<number>;
      try {
        await payout.query(LOCK_ROW, [low.codOrderId]);
        heard = suite.app
          .get(CarrierEventsService)
          .apply(
            await kit.api().scopeOf(suite.fixtures.a),
            accountId,
            [olderInVendure, newerInVendure].map(deliveredNow),
          );
        await untilOneWaitsOnALock(suite.app, 'cod_order');
        await payout.query(LOCK_ROW, [high.codOrderId]);
        await payout.commitTransaction();
      } finally {
        if (payout.isTransactionActive) await payout.rollbackTransaction();
        await payout.release();
      }

      expect(await heard).toBe(2);
      for (const order of [low, high]) {
        expect(await kit.orderRowOf(order)).toMatchObject({ deliveredAt: expect.any(Date) as Date });
      }
    },
    TEST_TIMEOUT_MS,
  );
});
