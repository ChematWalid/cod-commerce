import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import type { TenantScope } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { FINANCE_RETURN_FEE_CONSUMER, ReturnFeeConsumer } from '../../infrastructure/charges/return-fee.consumer';
import type { NamedParcel } from '../../infrastructure/ended-parcels.adapter';
import type { FinanceKit } from './finance-kit';

type Kit = Pick<FinanceKit, 'app' | 'newId' | 'sql' | 'inTransaction'>;

export const RETURN_DAY = '2026-12-20T10:00:00.000Z';

export function endedParcelsKit({ app, newId, sql, inTransaction }: Kit) {
  const parcelOf = async (business: BusinessFixture, codOrderId: string, carrierId: string): Promise<NamedParcel> => {
    const [parcelId, storeId] = [newId(), business.stores[0].id];
    await sql(
      `INSERT INTO parcel (id, "businessId", "storeId", "codOrderId", "orderId", "carrierAccountId", "batchId", reference,
         state, "openingAllowed", "createdAt", "stateAt", "dispatchedAt", "trackingStatus")
         VALUES ($1, $2, $3, $4, $4, $5, 9, $6, 'dispatched', true, now(), now(), now(), 'in-transit')`,
      [parcelId, business.businessId, storeId, codOrderId, carrierId, `finance-${parcelId}`],
    );
    return { parcelId, codOrderId, storeId };
  };

  const deliveryTo = (
    consumer: string,
    { businessId }: TenantScope,
    { topic, payload }: Pick<OutboxDelivery, 'topic' | 'payload'>,
  ): OutboxDelivery => {
    const outboxId = newId();
    return {
      ...{ outboxId, createdAt: new Date().toISOString(), businessId, storeId: null, aggregateId: '1', attempt: 1 },
      ...{ topic, payload, consumer, idempotencyKey: `${outboxId}:${consumer}` },
    };
  };

  const hearingReturn =
    (parcel: NamedParcel, endId: string | null, change: object = {}) =>
    (tx: TenantScope): Promise<void> => {
      const moved = { orderId: '1', from: 'in-transit', to: 'returned', at: RETURN_DAY, source: 'carrier' };
      const told = { topic: 'parcel.status_changed', payload: { ...parcel, ...moved, endId, ...change } } as const;
      return app()
        .get(ReturnFeeConsumer)
        .handle(deliveryTo(FINANCE_RETURN_FEE_CONSUMER, tx, told), tx);
    };
  const hearReturn = ({ businessId }: BusinessFixture, ...told: Parameters<typeof hearingReturn>): Promise<void> =>
    inTransaction(businessId, hearingReturn(...told));

  return { parcelOf, deliveryTo, hearingReturn, hearReturn };
}
