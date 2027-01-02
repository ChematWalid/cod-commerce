import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { projectionKit } from '../../../order-intake/tests/integration/cod-order-projection-kit';
import { ChargesRepository } from '../../infrastructure/charges/charges.repository';
import type { FinanceKit } from './finance-kit';

const DELIVERED_ON = '2026-12-10T10:00:00Z';
export const DELIVERED = `status = 'Delivered', "deliveredAt" = '${DELIVERED_ON}', "endId" = 1`;
export const RETURNED = `status = 'Returned', "returnedAt" = '${DELIVERED_ON}', "endId" = 1`;
export const LOST = `status = 'Returned', "lostAt" = '${DELIVERED_ON}', "endId" = 1`;

export const ON_THE_WAY = `status = 'Shipped', "deliveredAt" = NULL, "returnedAt" = NULL, "lostAt" = NULL, "acceptanceId" = NULL, "returnedCash" = NULL, "endId" = NULL`;

export type HeldOrdersKit = ReturnType<typeof heldOrdersKit>;

export function heldOrdersKit(kit: Pick<FinanceKit, 'app' | 'sql' | 'inTransaction'>, firstOrderId: number) {
  let orders: ReturnType<typeof projectionKit> | undefined;
  const seeds = () => (orders ??= projectionKit(kit.app(), firstOrderId));

  const order = async (
    business: BusinessFixture,
    carrierId: string,
    total: number,
    ending = DELIVERED,
  ): Promise<string> => {
    const { id } = await seeds().seedOrder(business, business.stores[0], { total });
    await kit.sql(`UPDATE cod_order SET "carrierAccountId" = $2, "dispatchedAt" = now(), ${ending} WHERE id = $1`, [
      id,
      carrierId,
    ]);
    return id;
  };
  const placed = async (
    business: BusinessFixture,
    seed: { readonly total: number; readonly at?: string },
    store: StoreFixture = business.stores[0],
  ) => (await seeds().seedOrder(business, store, seed)).id;
  const fee = ({ businessId }: BusinessFixture, carrierAccountId: string, amount: number, day = DELIVERED_ON) =>
    kit.inTransaction(businessId, (tx) =>
      kit
        .app()
        .get(ChargesRepository)
        .append(tx, { carrierAccountId, kind: 'return-fee', amount, occurredAt: new Date(day) }),
    );
  const payoutStateOf = async (id: string): Promise<unknown> => (await seeds().rowOf(id))['payoutState'];
  const coverageOf = (collectionId: string) =>
    kit.sql<{ codOrderId: string; amount: string; endId: string; isUnpaid: boolean; isStanding: boolean }>(
      `SELECT "codOrderId"::text, amount::text, "endId"::text, "isUnpaid", "undoneAt" IS NULL AS "isStanding"
         FROM carrier_collection_order WHERE "collectionId" = $1 ORDER BY "codOrderId"`,
      [collectionId],
    );
  const toldOf = async (collectionId: string): Promise<readonly unknown[]> =>
    (
      await kit.sql<{ payload: unknown }>(
        `SELECT payload FROM outbox_event WHERE topic = 'carrier.collection_recorded' AND "aggregateId" = $1`,
        [collectionId],
      )
    ).map(({ payload }) => payload);

  return { order, placed, fee, payoutStateOf, coverageOf, toldOf };
}
