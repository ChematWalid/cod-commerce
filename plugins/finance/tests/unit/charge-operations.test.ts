import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ChargeListService } from '../../application/charges/charge-list.service';
import { CorrectChargeService } from '../../application/charges/correct-charge.service';
import { PayChargesService } from '../../application/charges/pay-charges.service';
import { UndoPaymentService } from '../../application/charges/undo-payment.service';
import { chargeWorld } from '../fakes/charge-world';
import { CALLER, newRequest } from '../fakes/wallet-world';

const RETURN_DAY = new Date('2026-12-20T10:00:00Z');

function desk() {
  const world = chargeWorld();
  const [carrierAccountId, walletId] = [world.addCarrier(), world.wallets.add()];
  const feeId = world.owes(carrierAccountId, 200);
  const carrier = { carrierAccountId };
  const pay = (amount: number, change: object = {}, request = newRequest()) =>
    new PayChargesService(world.ports).pay(CALLER, { ...carrier, walletId, amount, ...change }, request);
  const correct = (billed: number, change: object = {}) =>
    new CorrectChargeService(world.ports).correct(
      CALLER,
      { ...carrier, entryId: feeId, billed, note: 'their bill', ...change },
      newRequest(),
    );
  const undo = (entryId: string, change: object = {}, request = newRequest()) =>
    new UndoPaymentService(world.ports).undo(CALLER, { ...carrier, entryId, note: 'not paid', ...change }, request);
  const state = () => [world.openOf(carrierAccountId), world.wallets.balanceOf(walletId)];
  return { ...world, carrierAccountId, walletId, feeId, pay, correct, undo, state };
}

describe('paying the charges of a carrier', () => {
  it('takes the money out of the wallet and settles as much, as one pair', async () => {
    const { pay, state, entries, wallets, carrierAccountId, locked } = desk();

    const { id } = await pay(200, { note: 'at the counter' });

    expect(state()).toEqual([0n, -200n]);
    expect(entries.at(-1)).toMatchObject({ id, kind: 'paid-in-cash', amount: -200, note: 'at the counter' });
    expect(wallets.entries).toMatchObject([
      { type: 'carrier-charge-paid', amount: -200, currency: 'DZD', groupId: id, carrierAccountId, actorId: 3 },
    ]);
    expect(locked).toEqual([carrierAccountId]);
    expect(wallets.activity).toEqual([['charge-paid', id]]);
  });

  it('is refused above what is open, and when nothing is', async () => {
    const { pay, state } = desk();

    await expect(pay(201)).rejects.toMatchObject({ code: C.CHARGE_ABOVE_OPEN });
    expect(state()).toEqual([200n, 0n]);
    await pay(200);
    await expect(pay(1)).rejects.toMatchObject({ code: C.CHARGE_ABOVE_OPEN });
  });

  it('happens once for the same request sent twice', async () => {
    const { pay, state } = desk();
    const request = newRequest();

    const [first, again] = [await pay(150, {}, request), await pay(150, {}, request)];

    expect(again).toEqual({ id: first.id, isNew: false });
    expect(state()).toEqual([50n, -150n]);
  });

  it('is refused for a carrier or a wallet the business does not have, and from a wallet in euros', async () => {
    const { pay, wallets } = desk();

    await expect(pay(1, { carrierAccountId: '1' })).rejects.toMatchObject({ code: C.CARRIER_NOT_FOUND });
    await expect(pay(1, { walletId: wallets.add({ currency: 'EUR' }) })).rejects.toMatchObject({
      code: C.CURRENCY_MISMATCH,
    });
  });
});

describe('undoing a payment of charges', () => {
  it('brings both sides back, once', async () => {
    const { pay, undo, state, entries, wallets } = desk();
    const { id: paid } = await pay(200);

    const { id } = await undo(paid);

    expect(state()).toEqual([200n, 0n]);
    expect(entries.at(-1)).toMatchObject({ id, kind: 'undo', amount: 200, aboutEntryId: paid, note: 'not paid' });
    expect(wallets.entries.at(-1)).toMatchObject({ type: 'undo', amount: 200, groupId: id });
    expect(wallets.activity.at(-1)).toEqual(['charge-payment-undone', id]);
    await expect(undo(paid)).rejects.toMatchObject({ code: C.CHARGE_ALREADY_UNDONE });
    expect(state()).toEqual([200n, 0n]);
  });

  it('answers the first undo to the same request again', async () => {
    const { pay, undo } = desk();
    const { id: paid } = await pay(200);
    const request = newRequest();

    const [first, again] = [await undo(paid, {}, request), await undo(paid, {}, request)];

    expect(again).toEqual({ id: first.id, isNew: false });
  });

  it('is refused for any other entry, for an undo itself, and for the entry of another carrier', async () => {
    const { pay, undo, correct, feeId, addCarrier } = desk();
    const { id: paid } = await pay(200);
    const correction = await correct(250);
    const { id: undone } = await undo(paid);

    for (const entryId of [feeId, correction?.id ?? '', undone]) {
      await expect(undo(entryId)).rejects.toMatchObject({ code: C.CHARGE_NOT_A_PAYMENT });
    }
    await expect(undo(paid, { carrierAccountId: addCarrier() })).rejects.toMatchObject({ code: C.CHARGE_NOT_FOUND });
  });

  it('is refused while the wallet is archived', async () => {
    const { pay, undo, walletId, wallets } = desk();
    const { id: paid } = await pay(200);
    await wallets.ports.wallets.change(CALLER.scope, walletId, { archivedAt: new Date() });

    await expect(undo(paid)).rejects.toMatchObject({
      ...{ code: C.WALLET_ARCHIVED, details: { wallet: { id: walletId, name: `W${walletId}` } } },
    });
  });
});

describe('correcting a billed return fee', () => {
  it.each([
    [150, -50],
    [250, 50],
    [0, -200],
  ])('to %i adds %i, on the day of the return', async (billed, amount) => {
    const { correct, entries, feeId, openOf, carrierAccountId, wallets } = desk();

    const correction = await correct(billed);

    expect(entries.at(-1)).toMatchObject({
      ...{ id: correction?.id, kind: 'fee-correction', amount, occurredAt: RETURN_DAY, aboutEntryId: feeId },
      ...{ actorId: '3', note: 'their bill' },
    });
    expect(openOf(carrierAccountId)).toBe(BigInt(billed));
    expect(wallets.activity).toEqual([['charge-corrected', correction?.id]]);
  });

  it('ends at the last amount billed, and adds nothing when it is right already', async () => {
    const { correct, entries, openOf, carrierAccountId } = desk();

    for (const billed of [150, 300]) await correct(billed);
    expect(await correct(300)).toBeNull();

    expect(entries.map(({ amount }) => amount)).toEqual([200, -50, 150]);
    expect(openOf(carrierAccountId)).toBe(300n);
  });

  it('after the fee was paid leaves the carrier owing the rest', async () => {
    const { pay, correct, state } = desk();
    await pay(200);

    await correct(150);

    expect(state()).toEqual([-50n, -200n]);
  });

  it.each(['compensation-returned', 'compensation-correction'] as const)(
    'sends who corrects a %s to the lost parcel it belongs to',
    async (kind) => {
      const { correct, ports, carrierAccountId, entries } = desk();
      const charge = { carrierAccountId, kind, amount: 1_000, occurredAt: RETURN_DAY };
      const entryId = await ports.charges.append(CALLER.scope, charge);
      const written = entries.length;

      await expect(correct(100, { entryId })).rejects.toMatchObject({ code: 'finance.charge-of-lost-parcel' });
      expect(entries).toHaveLength(written);
    },
  );

  it('is refused for an entry that is no fee, or is of another carrier', async () => {
    const { pay, correct, addCarrier } = desk();
    const { id: paid } = await pay(200);

    await expect(correct(150, { entryId: paid })).rejects.toMatchObject({ code: C.CHARGE_NOT_A_FEE });
    await expect(correct(150, { carrierAccountId: addCarrier() })).rejects.toMatchObject({ code: C.CHARGE_NOT_FOUND });
  });
});

describe('what a corrected charge tells', () => {
  it('is its ids and kind once, and nothing when it is right already', async () => {
    const { correct, corrections, feeId, carrierAccountId } = desk();

    const correction = await correct(150);
    await correct(150);

    expect(corrections).toEqual([
      {
        ...{ kind: 'fee-correction', entryId: correction?.id, aboutEntryId: feeId, carrierAccountId },
        ...{ storeId: null, codOrderId: null, parcelId: null },
      },
    ]);
  });
});

describe('the charges of a carrier', () => {
  it('come newest first, with the open sum over the whole list and the next position', async () => {
    const { pay, ports, carrierAccountId } = desk();
    const { id } = await pay(50);

    const page = await new ChargeListService(ports).page(CALLER.scope, carrierAccountId, { limit: 1 });

    expect(page).toMatchObject({ rows: [{ id, kind: 'paid-in-cash', amount: -50 }], open: '150', next: { id } });
  });

  it('are none and 0 open for a carrier that charged nothing, and unknown for one the business does not have', async () => {
    const { ports, addCarrier } = desk();
    const list = new ChargeListService(ports);

    expect(await list.page(CALLER.scope, addCarrier(), { limit: 5 })).toEqual({ rows: [], next: null, open: '0' });
    await expect(list.page(CALLER.scope, '1', { limit: 5 })).rejects.toMatchObject({ code: C.CARRIER_NOT_FOUND });
  });
});
