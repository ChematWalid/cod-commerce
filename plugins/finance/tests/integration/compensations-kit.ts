import type { CompensationsView, CompensationState, CompensationView, ParcelEnd, TenantScope } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { expect } from 'vitest';
import { FINANCE_LOST_PARCEL_CONSUMER, LostParcelConsumer } from '../../infrastructure/dues/lost-parcel.consumer';
import type { NamedParcel } from '../../infrastructure/ended-parcels.adapter';
import type { CaseDueEntry } from '../fakes/due-standing-cases';
import { endedParcelsKit } from './ended-parcels-kit';
import type { financeApiKit } from './finance-api-kit';
import type { FinanceKit } from './finance-kit';
import { refundsKit } from './refunds-kit';

export const LOST_DAY = '2026-12-10T10:00:00.000Z';
export const NOT_LOST_DAY = '2026-12-14T10:00:00.000Z';
export const PAID_DAY = '2026-12-12T10:00:00.000Z';
export const STATES: readonly CompensationState[] = ['owed', 'to-answer', 'settled'];

export function lostParcelsKit(kit: Pick<FinanceKit, 'app' | 'newId' | 'sql' | 'inTransaction'>) {
  const { app, newId, sql, inTransaction } = kit;
  const { parcelOf, deliveryTo } = endedParcelsKit(kit);
  const { enteredOn } = refundsKit(kit);
  const consumer = () => app().get(LostParcelConsumer);

  const hearingLost =
    (parcel: NamedParcel, endId: string | null, to = 'lost') =>
    (tx: TenantScope): Promise<void> => {
      const payload = { ...parcel, orderId: '1', from: 'in-transit', to, at: LOST_DAY, source: 'staff', endId };
      return consumer().handle(
        deliveryTo(FINANCE_LOST_PARCEL_CONSUMER, tx, { topic: 'parcel.status_changed', payload }),
        tx,
      );
    };
  const hearingNotLost =
    (parcel: NamedParcel, endId: string, from: ParcelEnd = 'lost') =>
    (tx: TenantScope): Promise<void> => {
      const corrected = { orderId: '1', carrierAccountId: '1', from, to: 'on_the_way', source: 'staff' };
      const payload = { ...parcel, ...corrected, endId, endedAt: LOST_DAY, recordedAt: NOT_LOST_DAY };
      return consumer().handle(
        deliveryTo(FINANCE_LOST_PARCEL_CONSUMER, tx, { topic: 'parcel.end_corrected', payload }),
        tx,
      );
    };
  const hearLost = ({ businessId }: BusinessFixture, ...told: Parameters<typeof hearingLost>): Promise<void> =>
    inTransaction(businessId, hearingLost(...told));
  const hearNotLost = ({ businessId }: BusinessFixture, ...told: Parameters<typeof hearingNotLost>): Promise<void> =>
    inTransaction(businessId, hearingNotLost(...told));
  const idsOf = async ({ parcelId }: NamedParcel): Promise<readonly string[]> =>
    (await sql<{ id: string }>('SELECT id::text FROM finance_due WHERE "parcelId" = $1 ORDER BY id', [parcelId])).map(
      ({ id }) => id,
    );

  const compensationWith = async (
    { businessId, stores }: BusinessFixture,
    carrierAccountId: string,
    entries: readonly CaseDueEntry[] = [],
    { codOrderId = newId(), dueAt = LOST_DAY } = {},
  ): Promise<string> => {
    const [id, [{ id: storeId }]] = [newId(), stores];
    await sql(
      `INSERT INTO finance_due ("businessId", "storeId", id, kind, "codOrderId", "parcelId", "endId", "carrierAccountId",
         "dueAt", "createdAt") VALUES ($1, $2, $3, 'carrier-compensation', $4, $3, $3, $5, $6, now())`,
      [businessId, storeId, id, codOrderId, carrierAccountId, dueAt],
    );
    await enteredOn({ id, businessId, storeId }, entries);
    return id;
  };

  const givenBackEntry = async (business: BusinessFixture, carrierAccountId: string): Promise<string> => {
    const dueId = await compensationWith(business, carrierAccountId, [
      { kind: 'reversed', amount: null },
      { kind: 'given-back', amount: 1 },
    ]);
    const [entry] = await sql<{ id: string }>(
      `SELECT id::text FROM finance_due_entry WHERE "dueId" = $1 AND kind = 'given-back'`,
      [dueId],
    );
    if (entry === undefined) throw new Error('nothing was given back');
    return entry.id;
  };

  return { givenBackEntry, parcelOf, hearingLost, hearingNotLost, hearLost, hearNotLost, idsOf, compensationWith };
}

export function compensationListKit({ compensations }: Pick<ReturnType<typeof financeApiKit>, 'compensations'>) {
  const listOf = async (query: Readonly<Record<string, string>> = {}): Promise<CompensationsView> => {
    const answer = await compensations(query);
    expect(answer.status, answer.text).toBe(200);
    return answer.body as CompensationsView;
  };
  const listed = async (id: string): Promise<CompensationView> => {
    const found = await Promise.all(STATES.map(async (state) => (await listOf({ state, limit: '100' })).rows));
    const [row, ...others] = found.flat().filter((one) => one.id === id);
    if (row === undefined) throw new Error(`the compensation ${id} is in no list`);
    expect(others).toEqual([]);
    return row;
  };
  return { listOf, listed };
}
