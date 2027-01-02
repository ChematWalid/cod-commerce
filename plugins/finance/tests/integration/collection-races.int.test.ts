import { FINANCE_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { PayChargesService } from '../../application/charges/pay-charges.service';
import { HeldCashService } from '../../application/collections/held-cash.service';
import { OpeningBalanceService } from '../../application/collections/opening-balance.service';
import { type Payout, RecordCollectionService } from '../../application/collections/record-collection.service';
import { UndoCollectionService } from '../../application/collections/undo-collection.service';
import type { OperationRequest } from '../../application/once';
import { ChargesRepository } from '../../infrastructure/charges/charges.repository';
import { financeKit, heldTransaction, untilWaiting } from './finance-kit';
import { DELIVERED, heldOrdersKit } from './held-orders-kit';

const kit = financeKit(951);
const { app, ledger, scopeOf, inTransaction, makeCarrier, makeWallet, newId, sql } = kit;
const { order, fee, payoutStateOf } = heldOrdersKit(kit, 951_000);
let a: BusinessFixture;

beforeAll(async () => {
  ({ a } = await kit.actingAsOwners());
});

const requestOf = (key = newId()): OperationRequest => ({ key, bodyHash: 'body' });
const callerOf = (scope: TenantScope) => ({ scope, actorId: undefined, mayWriteOff: true });

async function holding(...totals: readonly number[]) {
  const { businessId } = a;
  const [carrierAccountId, walletId] = [await makeCarrier(businessId), await makeWallet(businessId)];
  const ids: string[] = [];
  for (const total of totals) ids.push(await order(a, carrierAccountId, total));
  const shown = async () =>
    app()
      .get(HeldCashService)
      .orders(await scopeOf(businessId), carrierAccountId, { limit: 20 });
  const collect =
    (heldKey: string, change: Partial<Payout> = {}, request = requestOf()) =>
    (tx: TenantScope) =>
      app()
        .get(RecordCollectionService)
        .record(callerOf(tx), { carrierAccountId, walletId, heldKey, ...change }, request);
  const open = (heldKey: string) => (tx: TenantScope) =>
    app()
      .get(OpeningBalanceService)
      .record(
        callerOf(tx),
        { carrierAccountId, heldKey, endedBefore: new Date('2026-12-31T23:00:00Z'), note: 'before we began' },
        requestOf(),
      );
  const payInCash = (amount: number) => (tx: TenantScope) =>
    app().get(PayChargesService).pay(callerOf(tx), { carrierAccountId, walletId, amount }, requestOf());
  const undo = (collectionId: string) => (tx: TenantScope) =>
    app().get(UndoCollectionService).undo(callerOf(tx), { collectionId, note: 'counted twice' }, requestOf());
  const state = async () => {
    const scope = await scopeOf(businessId);
    const balance = (await ledger().balances(scope, [walletId])).get(walletId)?.balance ?? 0n;
    const { amount, charges } = await shown();
    return { held: amount, open: charges, wallet: String(balance) };
  };
  const standing = () =>
    sql(`SELECT 1 FROM carrier_collection_order WHERE "codOrderId" = ANY($1::bigint[]) AND "undoneAt" IS NULL`, [ids]);
  return { carrierAccountId, ids, shown, collect, open, payInCash, undo, state, standing };
}

describe('two payouts of one carrier at once', () => {
  it('the second waits, then is refused, and every order is covered once', async () => {
    const { shown, collect, state, standing } = await holding(2_000, 5_000);
    const { heldKey } = await shown();
    const first = await heldTransaction(kit, a.businessId, collect(heldKey));
    const refused = expect(inTransaction(a.businessId, collect(heldKey))).rejects.toMatchObject({
      code: C.HELD_CHANGED,
    });
    await untilWaiting(kit);
    await first.commit();

    await refused;
    expect(await state()).toEqual({ held: '0', open: '0', wallet: '7000' });
    expect(await standing()).toHaveLength(2);
  });

  it('the second goes through when the first rolls back', async () => {
    const { shown, collect, state } = await holding(2_000);
    const { heldKey } = await shown();
    const first = await heldTransaction(kit, a.businessId, collect(heldKey));
    const second = inTransaction(a.businessId, collect(heldKey));
    await untilWaiting(kit);
    await first.rollBack();
    await second;

    expect(await state()).toMatchObject({ held: '0', wallet: '2000' });
  });

  it('settle what the carrier owes once, though neither covers an order', async () => {
    const { shown, collect, state, carrierAccountId } = await holding();
    await fee(a, carrierAccountId, -200);
    const { heldKey } = await shown();
    const first = await heldTransaction(kit, a.businessId, collect(heldKey));
    const refused = expect(inTransaction(a.businessId, collect(heldKey))).rejects.toMatchObject({
      code: C.HELD_CHANGED,
    });
    await untilWaiting(kit);
    await first.commit();

    await refused;
    expect(await state()).toEqual({ held: '0', open: '0', wallet: '200' });
  });

  it('settle what the carrier owes once, when only the second covers an order', async () => {
    const { ids, shown, collect, state, carrierAccountId } = await holding(2_000);
    await fee(a, carrierAccountId, -200);
    const { heldKey } = await shown();
    const first = await heldTransaction(kit, a.businessId, collect(heldKey, { leaveOutOrderIds: ids }));
    const refused = expect(inTransaction(a.businessId, collect(heldKey))).rejects.toMatchObject({
      code: C.HELD_CHANGED,
    });
    await untilWaiting(kit);
    await first.commit();
    await refused;
    await inTransaction(a.businessId, collect((await shown()).heldKey));

    expect(await state()).toEqual({ held: '0', open: '0', wallet: '2200' });
  });

  it('one request sent twice is one payout', async () => {
    const { shown, collect, state } = await holding(2_000);
    const [{ heldKey }, request] = [await shown(), requestOf()];
    const first = await heldTransaction(kit, a.businessId, collect(heldKey, {}, request));
    const second = inTransaction(a.businessId, collect(heldKey, {}, request));
    await untilWaiting(kit);
    await first.commit();

    expect(await second).toEqual({ id: first.result.id, isNew: false });
    expect((await state()).wallet).toBe('2000');
  });
});

describe('an opening balance and real money of one carrier at once (issue 847)', () => {
  const openings = (carrierAccountId: string) =>
    sql<{ isOpeningBalance: boolean }>(
      'SELECT "isOpeningBalance" FROM carrier_collection WHERE "carrierAccountId" = $1 AND "undoneAt" IS NULL',
      [carrierAccountId],
    );

  it('the opening balance waits for the payout, then is refused, also with the figures of after it', async () => {
    const { ids, shown, collect, open, carrierAccountId } = await holding(2_000, 3_000);
    const { heldKey } = await shown();
    const paying = await heldTransaction(kit, a.businessId, collect(heldKey, { leaveOutOrderIds: ids.slice(1) }));
    const refused = expect(inTransaction(a.businessId, open(heldKey))).rejects.toMatchObject({ code: C.HELD_CHANGED });
    await untilWaiting(kit);
    await paying.commit();
    await refused;

    await expect(inTransaction(a.businessId, open((await shown()).heldKey))).rejects.toMatchObject({
      code: C.OPENING_BALANCE_AFTER_MONEY,
    });
    expect(await openings(carrierAccountId)).toEqual([{ isOpeningBalance: false }]);
  });

  it('the opening balance sees a payout that changed none of the figures it read', async () => {
    const { shown, collect, open, carrierAccountId, ids } = await holding(2_000);
    const { heldKey } = await shown();
    const gift = { leaveOutOrderIds: ids, amount: 50, differences: [{ category: 'other', amount: 50 }], note: 'extra' };
    const paying = await heldTransaction(kit, a.businessId, collect(heldKey, gift as Partial<Payout>));
    const refused = expect(inTransaction(a.businessId, open(heldKey))).rejects.toMatchObject({
      code: C.OPENING_BALANCE_AFTER_MONEY,
    });
    await untilWaiting(kit);
    await paying.commit();

    await refused;
    expect(await openings(carrierAccountId)).toEqual([{ isOpeningBalance: false }]);
  });

  it('the opening balance waits for a charge being paid in cash, then is refused', async () => {
    const { shown, open, payInCash, carrierAccountId } = await holding(2_000);
    await fee(a, carrierAccountId, 200);
    const { heldKey } = await shown();
    const paying = await heldTransaction(kit, a.businessId, payInCash(200));
    const refused = expect(inTransaction(a.businessId, open(heldKey))).rejects.toMatchObject({ code: C.HELD_CHANGED });
    await untilWaiting(kit);
    await paying.commit();
    await refused;

    await expect(inTransaction(a.businessId, open((await shown()).heldKey))).rejects.toMatchObject({
      code: C.OPENING_BALANCE_AFTER_MONEY,
    });
    expect(await openings(carrierAccountId)).toEqual([]);
  });

  it('the payout waits for the opening balance, then is refused with what is left', async () => {
    const { shown, collect, open, carrierAccountId } = await holding(2_000);
    const { heldKey } = await shown();
    const opening = await heldTransaction(kit, a.businessId, open(heldKey));
    const refused = expect(inTransaction(a.businessId, collect(heldKey))).rejects.toMatchObject({
      code: C.HELD_CHANGED,
    });
    await untilWaiting(kit);
    await opening.commit();

    await refused;
    expect(await openings(carrierAccountId)).toEqual([{ isOpeningBalance: true }]);
  });
});

describe('a payout and what happens to its carrier meanwhile', () => {
  it('leaves a delivery that is not committed yet held for the next one', async () => {
    const { shown, collect, state, carrierAccountId } = await holding(2_000);
    const late = await order(a, carrierAccountId, 900, `status = 'Shipped'`);
    const { heldKey } = await shown();
    const delivering = app().get(TransactionalConnection).rawConnection.createQueryRunner();
    await delivering.startTransaction();
    try {
      await delivering.query(`UPDATE cod_order SET ${DELIVERED} WHERE id = $1`, [late]);
      await inTransaction(a.businessId, collect(heldKey));
      await delivering.commitTransaction();
    } finally {
      if (delivering.isTransactionActive) await delivering.rollbackTransaction();
      await delivering.release();
    }

    expect(await state()).toMatchObject({ held: '900', wallet: '2000' });
    expect(await payoutStateOf(late)).toBeNull();
  });

  it('is refused when the end of one of its orders is taken back while it waits', async () => {
    const { ids, shown, collect, state } = await holding(2_000, 3_000);
    const { heldKey } = await shown();
    const correcting = app().get(TransactionalConnection).rawConnection.createQueryRunner();
    await correcting.startTransaction();
    try {
      await correcting.query(`UPDATE cod_order SET "deliveredAt" = NULL, status = 'Shipped' WHERE id = $1`, [ids[0]]);
      const refused = expect(inTransaction(a.businessId, collect(heldKey))).rejects.toMatchObject({
        code: C.HELD_CHANGED,
      });
      await untilWaiting(kit);
      await correcting.commitTransaction();
      await refused;
    } finally {
      if (correcting.isTransactionActive) await correcting.rollbackTransaction();
      await correcting.release();
    }

    expect(await state()).toMatchObject({ held: '3000', wallet: '0' });
  });

  it('waits for a fee being charged, then is refused with it', async () => {
    const { shown, collect, state, carrierAccountId } = await holding(2_000);
    const { heldKey } = await shown();
    const charge = { carrierAccountId, kind: 'return-fee', amount: 200, occurredAt: new Date() } as const;
    const charging = await heldTransaction(kit, a.businessId, (tx) => app().get(ChargesRepository).append(tx, charge));
    const refused = expect(inTransaction(a.businessId, collect(heldKey))).rejects.toMatchObject({
      ...{ code: C.HELD_CHANGED, details: { held: { openCharges: '200' } } },
    });
    await untilWaiting(kit);
    await charging.commit();

    await refused;
    expect(await state()).toEqual({ held: '2000', open: '200', wallet: '0' });
  });
});

describe('two undos of one payout at once', () => {
  it('the second waits, then finds it undone', async () => {
    const { shown, collect, undo, state } = await holding(2_000);
    const { id } = await inTransaction(a.businessId, collect((await shown()).heldKey));
    const first = await heldTransaction(kit, a.businessId, undo(id));
    const refused = expect(inTransaction(a.businessId, undo(id))).rejects.toMatchObject({
      code: C.COLLECTION_ALREADY_UNDONE,
    });
    await untilWaiting(kit);
    await first.commit();

    await refused;
    expect(await state()).toEqual({ held: '2000', open: '0', wallet: '0' });
  });
});

describe('the database', () => {
  it('keeps one standing payout per order, whatever the code does', async () => {
    const { shown, collect, ids } = await holding(2_000);
    await inTransaction(a.businessId, collect((await shown()).heldKey));

    const copied = sql(
      `INSERT INTO carrier_collection_order ("businessId", "storeId", id, "collectionId", "codOrderId", "endId", amount, "isUnpaid")
         SELECT "businessId", "storeId", id + 1, "collectionId", "codOrderId", "endId", amount, "isUnpaid"
           FROM carrier_collection_order WHERE "codOrderId" = $1`,
      [ids[0]],
    );

    await expect(copied).rejects.toThrow('carrier_collection_order_standing');
  });
});
