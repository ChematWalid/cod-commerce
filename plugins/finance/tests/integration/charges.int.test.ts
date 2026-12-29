import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ChargeListService } from '../../application/charges/charge-list.service';
import { PostReturnFeeService } from '../../application/charges/post-return-fee.service';
import { FinanceSettingsService } from '../../application/finance-settings.service';
import type { ReturnedParcel } from '../../domain/charges/charge';
import type { PagePosition } from '../../domain/page';
import { CarrierChargeEntryEntity } from '../../infrastructure/charges/carrier-charge-entry.entity';
import { A, B, financeKit, heldTransaction, untilWaiting } from './finance-kit';

const kit = financeKit(945);
const { app, newId, sql, rowsOf, scopeOf, inTransaction, makeCarrier } = kit;
const RETURNED_AT = new Date('2026-12-20T10:00:00.000Z');

const parcelOf = (carrierAccountId: string, change: Partial<ReturnedParcel> = {}): ReturnedParcel => ({
  ...{ endId: newId(), parcelId: newId(), codOrderId: '900', storeId: '5', carrierAccountId },
  ...{ deliveryType: 'home', returnedAt: RETURNED_AT },
  ...change,
});
const postIn = (parcel: ReturnedParcel) => (tx: Parameters<PostReturnFeeService['post']>[0]) =>
  app().get(PostReturnFeeService).post(tx, parcel);
const post = (parcel: ReturnedParcel, business = A) => inTransaction(business, postIn(parcel));
const chargesOf = (carrierAccountId: string) =>
  sql<{ id: string; kind: string; amount: string; parcelId: string; storeId: string; occurredAt: Date }>(
    `SELECT id::text, kind, amount::text, "parcelId"::text, "storeId"::text, "occurredAt" FROM carrier_charge_entry
       WHERE "carrierAccountId" = $1 ORDER BY id`,
    [carrierAccountId],
  );
const setReturnFee = (business: string, returnFee: number) =>
  inTransaction(business, (scope) =>
    app()
      .get(FinanceSettingsService)
      .change({ scope, actorId: undefined }, { returnFee }, { key: newId(), bodyHash: 'body' }),
  );

describe('the fee of a returned parcel', () => {
  it("is the carrier account's own, by how the parcel was delivered, and touches no wallet", async () => {
    const carrier = await makeCarrier(A, { home: 350, desk: 250 });
    const [home, desk] = [parcelOf(carrier), parcelOf(carrier, { deliveryType: 'desk' })];

    await post(home);
    await post(desk);

    expect(await chargesOf(carrier)).toMatchObject([
      { kind: 'return-fee', amount: '350', parcelId: home.parcelId, storeId: '5', occurredAt: RETURNED_AT },
      { kind: 'return-fee', amount: '250', parcelId: desk.parcelId },
    ]);
    expect(await sql('SELECT id FROM wallet_transaction WHERE "businessId" = $1', [A])).toEqual([]);
  });

  it('is the default until the business sets its own, which another business does not see', async () => {
    const { a, b } = await kit.actingAsOwners();
    const [business, other] = [a.businessId, b.businessId];
    const [carrier, ofOther] = [await makeCarrier(business), await makeCarrier(other)];

    await post(parcelOf(carrier), business);
    await setReturnFee(business, 190);
    await setReturnFee(business, 180);
    await post(parcelOf(carrier), business);
    await post(parcelOf(ofOther), other);

    expect((await chargesOf(carrier)).map(({ amount }) => amount)).toEqual(['200', '180']);
    expect((await chargesOf(ofOther)).map(({ amount }) => amount)).toEqual(['200']);
    expect(await sql('SELECT "returnFee" FROM finance_settings WHERE "businessId" = $1', [business])).toEqual([
      { returnFee: 180 },
    ]);
  });

  it('is no row for an account that charges nothing, and still the own fee of a deleted one', async () => {
    const [free, deleted] = [await makeCarrier(A, { home: 0 }), await makeCarrier(A, { home: 350, isDeleted: true })];

    await post(parcelOf(free));
    await post(parcelOf(deleted));

    expect(await chargesOf(free)).toEqual([]);
    expect((await chargesOf(deleted)).map(({ amount }) => amount)).toEqual(['350']);
  });

  it('is one row for one end told twice, one after the other and at the same time', async () => {
    const carrier = await makeCarrier(A);
    const parcel = parcelOf(carrier);
    const first = await heldTransaction(kit, A, postIn(parcel));
    const second = post(parcel);
    await untilWaiting(kit);
    await first.commit();
    await second;
    await post(parcel);

    expect(await chargesOf(carrier)).toHaveLength(1);
  });

  it("is refused for another business's account, and leaves nothing behind", async () => {
    const carrier = await makeCarrier(B, { home: 350 });
    const parcel = parcelOf(carrier);

    await expect(post(parcel)).rejects.toMatchObject({ code: C.CARRIER_NOT_FOUND });

    expect(await chargesOf(carrier)).toEqual([]);
    expect(await sql('SELECT id FROM finance_key WHERE key = $1', [`fee:${parcel.endId}`])).toEqual([]);
  });
});

describe('the table of the charges', () => {
  const insert = async (values: object) =>
    rowsOf(CarrierChargeEntryEntity).insert(await scopeOf(A), {
      ...{ id: newId(), carrierAccountId: '8', kind: 'return-fee', amount: '1' },
      ...{ occurredAt: RETURNED_AT, createdAt: RETURNED_AT, ...values },
    });

  it.each(['UPDATE', 'DELETE'] as const)('refuses to change an entry: %s', async (verb) => {
    const id = newId();
    await insert({ id });
    const change =
      verb === 'UPDATE' ? 'UPDATE carrier_charge_entry SET amount = 2' : 'DELETE FROM carrier_charge_entry';

    await expect(sql(`${change} WHERE id = $1`, [id])).rejects.toThrow('carrier_charge_entry is append-only');
  });

  it('refuses an amount of 0', async () => {
    await expect(insert({ amount: '0' })).rejects.toMatchObject({ driverError: { code: '23514' } });
  });

  it.each([
    ['undo of one payment', { kind: 'undo', aboutEntryId: '31' }],
    ['reversal of one fee', { kind: 'fee-reversed', aboutEntryId: '32' }],
  ])('refuses a second %s', async (_case, values) => {
    await insert(values);

    await expect(insert(values)).rejects.toMatchObject({ driverError: { code: '23505' } });
  });

  it('refuses a second payout owed back for one order', async () => {
    const [collectionId, coverageId] = [newId(), newId()];
    await sql(
      `INSERT INTO carrier_collection ("businessId", id, "carrierAccountId", "coveredAmount", charges, "expectedAmount",
         "receivedAmount", difference, "orderCount", "isOpeningBalance", "createdAt")
         VALUES ($1, $2, 8, 1, 0, 1, 1, 0, 1, false, now())`,
      [A, collectionId],
    );
    await sql(
      `INSERT INTO carrier_collection_order ("businessId", "storeId", id, "collectionId", "codOrderId", "endId", amount,
         "isUnpaid") VALUES ($1, 5, $2, $3, 900, 1, 1, false)`,
      [A, coverageId, collectionId],
    );
    const owedBack = { kind: 'payout-owed-back', coverageId };
    await insert(owedBack);

    await expect(insert(owedBack)).rejects.toMatchObject({ driverError: { code: '23505' } });
  });

  it.each([
    ['undo', { kind: 'undo' }],
    ['reversal', { kind: 'fee-reversed' }],
    ['correction', { kind: 'fee-correction' }],
    ['payout owed back', { kind: 'payout-owed-back', aboutEntryId: '35' }],
  ])('refuses the %s that does not name what it is about', async (_case, values) => {
    await expect(insert(values)).rejects.toMatchObject({ driverError: { code: '23514' } });
  });

  it('takes a second correction of one fee', async () => {
    const correction = { kind: 'fee-correction', aboutEntryId: '34' };
    await insert(correction);

    await expect(insert(correction)).resolves.toBeUndefined();
  });

  it('refuses settings below 0, and a second row of a business', async () => {
    const settle = (returnFee: number) =>
      sql(`INSERT INTO finance_settings ("businessId", id, "returnFee", "updatedAt") VALUES (6, $1, $2, now())`, [
        newId(),
        returnFee,
      ]);

    await expect(settle(-1)).rejects.toMatchObject({ driverError: { code: '23514' } });
    await settle(0);
    await expect(settle(1)).rejects.toMatchObject({ driverError: { code: '23505' } });
  });
});

describe('the pages of the charges', () => {
  it('neither repeat nor skip entries of the same moment, and stay with one carrier', async () => {
    const [carrier, other] = [await makeCarrier(A), await makeCarrier(A)];
    for (let parcel = 0; parcel < 3; parcel += 1) await post(parcelOf(carrier));
    await post(parcelOf(other));
    const scope = await scopeOf(A);
    const list = app().get(ChargeListService);

    const walked: string[] = [];
    let after: PagePosition | undefined;
    do {
      const { rows, next } = await list.page(scope, carrier, { after, limit: 2 });
      walked.push(...rows.map(({ id }) => id));
      after = next ?? undefined;
    } while (after !== undefined);

    expect(walked).toEqual((await chargesOf(carrier)).map(({ id }) => id).reverse());
    expect((await list.page(scope, carrier, { limit: 2 })).open).toBe('600');
  });
});
