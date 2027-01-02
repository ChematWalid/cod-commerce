import { CodOrderLocks } from '@cod/plugin-order-intake';
import { FINANCE_ERROR_CODES as C, type ParcelEnd, type TenantScope } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { HeldCashService } from '../../application/collections/held-cash.service';
import { RecordCollectionService } from '../../application/collections/record-collection.service';
import { UndoCollectionService } from '../../application/collections/undo-collection.service';
import type { OperationRequest } from '../../application/once';
import { endedParcelsKit } from './ended-parcels-kit';
import { financeKit, heldTransaction, untilWaiting } from './finance-kit';
import { DELIVERED, heldOrdersKit, ON_THE_WAY, RETURNED } from './held-orders-kit';

const kit = financeKit(963);
const { app, ledger, scopeOf, inTransaction, makeCarrier, makeWallet, newId, sql } = kit;
const { order, payoutStateOf } = heldOrdersKit(kit, 963_000);
const { parcelOf, hearingReturn, hearingCorrection, chargesIn } = endedParcelsKit(kit);
let a: BusinessFixture;

beforeAll(async () => {
  ({ a } = await kit.actingAsOwners());
});

type Work = (tx: TenantScope) => Promise<unknown>;
const requestOf = (): OperationRequest => ({ key: newId(), bodyHash: 'body' });
const callerOf = (scope: TenantScope) => ({ scope, actorId: undefined, mayWriteOff: true });

async function first(one: Work, thenOther: Work): Promise<PromiseSettledResult<unknown>> {
  const holding = await heldTransaction(kit, a.businessId, one);
  const waiting = Promise.allSettled([inTransaction(a.businessId, thenOther)]);
  await untilWaiting(kit);
  await holding.commit();
  const [settled] = await waiting;
  return settled;
}

async function parcelWorld() {
  const { businessId } = a;
  const carrierAccountId = await makeCarrier(businessId, { home: 350, desk: 350 });
  const walletId = await makeWallet(businessId);
  const orderId = await order(a, carrierAccountId, 3_500, ON_THE_WAY);
  const parcel = await parcelOf(a, orderId, carrierAccountId);
  const now = async (facts: string, endId = '1') => {
    await sql(`UPDATE cod_order SET ${ON_THE_WAY} WHERE id = $1`, [orderId]);
    await sql(`UPDATE cod_order SET ${facts.replace('"endId" = 1', `"endId" = ${endId}`)} WHERE id = $1`, [orderId]);
  };
  const shown = async () =>
    app()
      .get(HeldCashService)
      .orders(await scopeOf(businessId), carrierAccountId, { limit: 20 });
  const collecting =
    (heldKey: string): Work =>
    (tx) =>
      app().get(RecordCollectionService).record(callerOf(tx), { carrierAccountId, walletId, heldKey }, requestOf());
  const collect = async (): Promise<string> => {
    const { heldKey } = await shown();
    const { id } = await inTransaction(businessId, (tx) =>
      app().get(RecordCollectionService).record(callerOf(tx), { carrierAccountId, walletId, heldKey }, requestOf()),
    );
    return id;
  };
  const undoing =
    (collectionId: string): Work =>
    (tx) =>
      app().get(UndoCollectionService).undo(callerOf(tx), { collectionId, note: 'counted twice' }, requestOf());
  const correcting = (endId: string, from?: ParcelEnd): Work => hearingCorrection(parcel, endId, from);
  const state = async () => {
    const { amount, charges } = await shown();
    const balance = (await ledger().balances(await scopeOf(businessId), [walletId])).get(walletId)?.balance ?? 0n;
    return { held: amount, open: charges, wallet: String(balance), payoutState: await payoutStateOf(orderId) };
  };
  return { carrierAccountId, parcel, now, shown, collecting, collect, undoing, correcting, state };
}

async function collectedThenCorrected() {
  const world = await parcelWorld();
  const endId = newId();
  await world.now(DELIVERED, endId);
  const collectionId = await world.collect();
  await world.now(ON_THE_WAY);
  return { ...world, endId, collectionId };
}

describe('a corrected delivery and the undo of its payout at once', () => {
  it('the undo waits, then counters what was owed back', async () => {
    const { correcting, undoing, endId, collectionId, state, carrierAccountId } = await collectedThenCorrected();

    expect(await first(correcting(endId), undoing(collectionId))).toMatchObject({ status: 'fulfilled' });

    expect(await state()).toEqual({ held: '0', open: '0', wallet: '0', payoutState: null });
    expect(await chargesIn(carrierAccountId)).toEqual([
      ['payout-owed-back', 3_500],
      ['undo', -3_500],
    ]);
  });

  it('the correction waits, then finds nothing to give back', async () => {
    const { correcting, undoing, endId, collectionId, state, carrierAccountId } = await collectedThenCorrected();

    expect(await first(undoing(collectionId), correcting(endId))).toMatchObject({ status: 'fulfilled' });

    expect(await state()).toEqual({ held: '0', open: '0', wallet: '0', payoutState: null });
    expect(await chargesIn(carrierAccountId)).toEqual([]);
  });
});

describe('a corrected delivery and another payout at once', () => {
  it('the payout waits, then is refused with the order held again and the cash owed back', async () => {
    const { correcting, collecting, shown, now, endId, state } = await collectedThenCorrected();
    await now(DELIVERED, newId());
    const { heldKey } = await shown();

    const refused = await first(correcting(endId), collecting(heldKey));

    const figures = { held: '3500', orderCount: 1, openCharges: '3500', heldKey: (await shown()).heldKey };
    expect(refused).toMatchObject({
      ...{ status: 'rejected', reason: { code: C.HELD_CHANGED, details: { held: figures } } },
    });

    expect(await state()).toEqual({ held: '3500', open: '3500', wallet: '3500', payoutState: null });
    await inTransaction(a.businessId, collecting(figures.heldKey));
    expect(await state()).toEqual({ held: '0', open: '0', wallet: '3500', payoutState: 'withdrawn' });
  });

  it('the correction waits for the payout of another order, then is owed back beside it', async () => {
    const { correcting, collecting, shown, endId, state, carrierAccountId } = await collectedThenCorrected();
    await order(a, carrierAccountId, 2_000);
    const { heldKey } = await shown();

    expect(await first(collecting(heldKey), correcting(endId))).toMatchObject({ status: 'fulfilled' });

    expect(await state()).toEqual({ held: '0', open: '3500', wallet: '5500', payoutState: null });
  });
});

describe('one correction told twice at once', () => {
  it('releases a delivery once', async () => {
    const { correcting, endId, state, carrierAccountId } = await collectedThenCorrected();

    expect(await first(correcting(endId), correcting(endId))).toMatchObject({ status: 'fulfilled' });

    expect(await state()).toMatchObject({ open: '3500', payoutState: null });
    expect(await chargesIn(carrierAccountId)).toEqual([['payout-owed-back', 3_500]]);
  });

  it('reverses a fee once', async () => {
    const { correcting, parcel, now, carrierAccountId } = await parcelWorld();
    const endId = newId();
    await now(RETURNED, endId);
    await inTransaction(a.businessId, hearingReturn(parcel, endId));
    await now(ON_THE_WAY);

    const settled = await first(correcting(endId, 'returned'), correcting(endId, 'returned'));

    expect(settled).toMatchObject({ status: 'fulfilled' });
    expect(await chargesIn(carrierAccountId)).toEqual([
      ['return-fee', 350],
      ['fee-reversed', -350],
    ]);
  });
});

describe('a return and its correction heard at once', () => {
  it.each([
    [
      'fee first, is reversed',
      true,
      [
        ['return-fee', 350],
        ['fee-reversed', -350],
      ],
    ],
    ['correction first, never has a fee', false, []],
  ] as const)('the %s', async (_case, isFeeFirst, charges) => {
    const { correcting, parcel, carrierAccountId } = await parcelWorld();
    const endId = newId();
    const [fee, correction] = [hearingReturn(parcel, endId), correcting(endId, 'returned')];

    const settled = await (isFeeFirst ? first(fee, correction) : first(correction, fee));

    expect(settled).toMatchObject({ status: 'fulfilled' });
    expect(await chargesIn(carrierAccountId)).toEqual(charges);
  });
});

describe('a return told without its end, which locks the order first, and its correction at once', () => {
  it('end without a deadlock, the cash owed back and the fee reversed', async () => {
    const { correcting, parcel, now, collect, state, carrierAccountId } = await parcelWorld();
    const endId = newId();
    await now(`${RETURNED}, "acceptanceId" = 1, "acceptanceVersion" = 1, "returnedCash" = 500`, endId);
    await collect();
    await now(ON_THE_WAY);

    const corrected = await inTransaction(a.businessId, async (tx) => {
      await app().get(CodOrderLocks).byIdAscending(tx, [parcel.codOrderId]);
      const waiting = Promise.allSettled([inTransaction(a.businessId, correcting(endId, 'returned'))]);
      await untilWaiting(kit);
      await hearingReturn(parcel, endId)(tx);
      return { waiting };
    });

    expect(await corrected.waiting).toMatchObject([{ status: 'fulfilled' }]);
    expect(await state()).toMatchObject({ held: '0', open: '500', payoutState: null });
    expect(await chargesIn(carrierAccountId)).toEqual([
      ['return-fee', 350],
      ['payout-owed-back', 500],
      ['fee-reversed', -350],
    ]);
  });
});
