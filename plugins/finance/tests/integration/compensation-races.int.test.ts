import { FINANCE_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { HeldCashService } from '../../application/collections/held-cash.service';
import { RecordCollectionService } from '../../application/collections/record-collection.service';
import { RecordCompensationEntryService } from '../../application/dues/record-compensation-entry.service';
import type { OperationRequest } from '../../application/once';
import { compensationStandingOf } from '../../domain/dues/compensation';
import { DueRepository } from '../../infrastructure/dues/due.repository';
import { lostParcelsKit, PAID_DAY } from './compensations-kit';
import { endedParcelsKit } from './ended-parcels-kit';
import { financeKit, heldTransaction, untilWaiting } from './finance-kit';
import { heldOrdersKit, LOST } from './held-orders-kit';

const kit = financeKit(967);
const { app, ledger, scopeOf, inTransaction, makeCarrier, makeWallet, newId } = kit;
const { order } = heldOrdersKit(kit, 967_000);
const { parcelOf, hearingLost, hearingNotLost, hearLost, idsOf } = lostParcelsKit(kit);
const { chargesIn } = endedParcelsKit(kit);
let a: BusinessFixture;

beforeAll(async () => {
  ({ a } = await kit.actingAsOwners());
});

type Work = (tx: TenantScope) => Promise<unknown>;
const requestOf = (key = newId()): OperationRequest => ({ key, bodyHash: 'body' });
const callerOf = (scope: TenantScope) => ({ scope, actorId: undefined, mayWriteOff: true });
const occurredAt = new Date(PAID_DAY);

async function first(one: Work, thenOther: Work): Promise<PromiseSettledResult<unknown>> {
  const holding = await heldTransaction(kit, a.businessId, one);
  const waiting = Promise.allSettled([inTransaction(a.businessId, thenOther)]);
  await untilWaiting(kit);
  await holding.commit();
  const [settled] = await waiting;
  return settled;
}

async function lostParcel() {
  const { businessId } = a;
  const [carrierAccountId, walletId] = [await makeCarrier(businessId), await makeWallet(businessId)];
  const parcel = await parcelOf(a, await order(a, carrierAccountId, 3_500, LOST), carrierAccountId);
  const endId = newId();
  await hearLost(a, parcel, endId);
  const [id = ''] = await idsOf(parcel);
  const service = () => app().get(RecordCompensationEntryService);
  const receiving =
    (amount: number, request = requestOf()): Work =>
    (tx) =>
      service().receive(callerOf(tx), id, { amount, walletId, method: 'cash', occurredAt }, request);
  const givingBack =
    (amount: number, from: string | null = walletId): Work =>
    (tx) =>
      service().giveBack(callerOf(tx), id, { amount, walletId: from, occurredAt }, requestOf());
  const notLost: Work = hearingNotLost(parcel, endId);
  const standing = async () =>
    compensationStandingOf(
      await app()
        .get(DueRepository)
        .entriesOf(await scopeOf(businessId), id),
    );
  const balance = async () =>
    (await ledger().balances(await scopeOf(businessId), [walletId])).get(walletId)?.balance ?? 0n;
  return { carrierAccountId, walletId, parcel, id, endId, receiving, givingBack, notLost, standing, balance };
}

async function toAnswer(amount: number) {
  const world = await lostParcel();
  await inTransaction(a.businessId, world.receiving(amount));
  await inTransaction(a.businessId, world.notLost);
  return world;
}

describe('two answers to one compensation at once', () => {
  it('give back 1 000 of 1 500 each: the second waits and is refused', async () => {
    const { givingBack, standing, balance } = await toAnswer(1_500);

    expect(await first(givingBack(1_000), givingBack(1_000))).toMatchObject({
      ...{ status: 'rejected', reason: { code: C.MORE_THAN_TO_ANSWER } },
    });

    expect(await standing()).toMatchObject({ state: 'to-answer', left: 500 });
    expect(await balance()).toBe(500n);
  });

  it('one out of the wallet, one from the next payout: the second waits and is refused', async () => {
    const { givingBack, carrierAccountId, balance } = await toAnswer(1_500);

    expect(await first(givingBack(1_500), givingBack(1_500, null))).toMatchObject({
      ...{ status: 'rejected', reason: { code: C.MORE_THAN_TO_ANSWER } },
    });

    expect(await balance()).toBe(0n);
    expect(await chargesIn(carrierAccountId)).toEqual([]);
  });

  it('one request sent twice writes once', async () => {
    const { receiving, standing, balance } = await lostParcel();
    const request = requestOf();

    const repeated = await first(receiving(1_500, request), receiving(1_500, request));

    expect(repeated).toMatchObject({ status: 'fulfilled', value: { isNew: false } });
    expect(await standing()).toMatchObject({ received: 1_500 });
    expect(await balance()).toBe(1_500n);
  });
});

describe('a payment and "it is not lost" at once', () => {
  it.each([
    ['the payment', true],
    ['the correction', false],
  ])('%s first: the other waits, and the money is there to answer', async (_case, isPaymentFirst) => {
    const { receiving, notLost, standing, balance } = await lostParcel();

    const settled = await (isPaymentFirst ? first(receiving(1_500), notLost) : first(notLost, receiving(1_500)));

    expect(settled).toMatchObject({ status: 'fulfilled' });
    expect(await standing()).toMatchObject({ state: 'to-answer', received: 1_500, left: 1_500 });
    expect(await balance()).toBe(1_500n);
  });
});

describe('a loss and its correction told at once', () => {
  it.each([
    ['the loss', true],
    ['the correction', false],
  ])('%s first: one closed compensation', async (_case, isLossFirst) => {
    const carrier = await makeCarrier(a.businessId);
    const parcel = await parcelOf(a, await order(a, carrier, 3_500, LOST), carrier);
    const endId = newId();
    const [loss, correction] = [hearingLost(parcel, endId), hearingNotLost(parcel, endId)];

    const settled = await (isLossFirst ? first(loss, correction) : first(correction, loss));

    expect(settled).toMatchObject({ status: 'fulfilled' });
    const [id = '', ...others] = await idsOf(parcel);
    expect(others).toEqual([]);
    const entries = await app()
      .get(DueRepository)
      .entriesOf(await scopeOf(a.businessId), id);
    expect(entries.map(({ kind }) => kind)).toEqual(['reversed']);
  });

  it('the loss told twice: one compensation', async () => {
    const carrier = await makeCarrier(a.businessId);
    const parcel = await parcelOf(a, await order(a, carrier, 3_500, LOST), carrier);
    const loss = hearingLost(parcel, newId());

    expect(await first(loss, loss)).toMatchObject({ status: 'fulfilled' });

    expect(await idsOf(parcel)).toHaveLength(1);
  });

  it('the correction told twice: reversed once', async () => {
    const { notLost, id } = await lostParcel();

    expect(await first(notLost, notLost)).toMatchObject({ status: 'fulfilled' });

    const entries = await app()
      .get(DueRepository)
      .entriesOf(await scopeOf(a.businessId), id);
    expect(entries.map(({ kind }) => kind)).toEqual(['reversed']);
  });
});

describe('money taken from the next payout and a payout at once', () => {
  it('the payout waits, then is refused with what is owed now', async () => {
    const { givingBack, carrierAccountId, walletId } = await toAnswer(1_500);
    await order(a, carrierAccountId, 7_000);
    const shown = await app()
      .get(HeldCashService)
      .orders(await scopeOf(a.businessId), carrierAccountId, { limit: 20 });
    const collecting: Work = (tx) =>
      app()
        .get(RecordCollectionService)
        .record(callerOf(tx), { carrierAccountId, walletId, heldKey: shown.heldKey }, requestOf());

    expect(await first(givingBack(1_500, null), collecting)).toMatchObject({
      ...{ status: 'rejected', reason: { code: C.HELD_CHANGED, details: { held: { openCharges: '1500' } } } },
    });

    expect(await chargesIn(carrierAccountId)).toEqual([['compensation-returned', 1_500]]);
  });
});
