import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import type { CarrierChargeKind, ParcelEnd, TenantScope } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { FINANCE_RETURN_FEE_CONSUMER, ReturnFeeConsumer } from '../../infrastructure/charges/return-fee.consumer';
import {
  EndCorrectedConsumer,
  FINANCE_END_CORRECTED_CONSUMER,
} from '../../infrastructure/collections/end-corrected.consumer';
import type { NamedParcel } from '../../infrastructure/ended-parcels.adapter';
import type { ChargeShown } from '../fakes/ended-parcel-cases';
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

  const hearingCorrection =
    (parcel: NamedParcel, endId: string, from: ParcelEnd = 'delivered') =>
    (tx: TenantScope): Promise<void> => {
      const corrected = { orderId: '1', carrierAccountId: '1', from, to: 'on_the_way', source: 'staff' };
      const payload = { ...parcel, ...corrected, endId, endedAt: RETURN_DAY, recordedAt: RETURN_DAY };
      const told = { topic: 'parcel.end_corrected', payload } as const;
      return app()
        .get(EndCorrectedConsumer)
        .handle(deliveryTo(FINANCE_END_CORRECTED_CONSUMER, tx, told), tx);
    };
  const hearCorrection = (
    { businessId }: BusinessFixture,
    ...told: Parameters<typeof hearingCorrection>
  ): Promise<void> => inTransaction(businessId, hearingCorrection(...told));

  const chargesIn = (carrierId: string) =>
    sql<{ kind: CarrierChargeKind; amount: number }>(
      `SELECT kind, amount::int FROM carrier_charge_entry WHERE "carrierAccountId" = $1 ORDER BY id`,
      [carrierId],
    ).then((rows) => rows.map(({ kind, amount }): ChargeShown => [kind, amount]));

  return { parcelOf, deliveryTo, hearingReturn, hearReturn, hearingCorrection, hearCorrection, chargesIn };
}
