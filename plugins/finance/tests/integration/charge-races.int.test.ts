import { FINANCE_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { CorrectChargeService } from '../../application/charges/correct-charge.service';
import { PayChargesService } from '../../application/charges/pay-charges.service';
import { UndoPaymentService } from '../../application/charges/undo-payment.service';
import type { OperationRequest } from '../../application/once';
import { WalletAdminService } from '../../application/wallets/wallet-admin.service';
import { PgCarrierLock } from '../../infrastructure/charges/pg-carrier-lock';
import { ChargesRepository } from '../../infrastructure/charges/charges.repository';
import { financeKit, heldTransaction, untilWaiting } from './finance-kit';

const kit = financeKit(946);
const { app, ledger, scopeOf, inTransaction, makeCarrier, makeWallet, newId } = kit;
let business: string;

beforeAll(async () => {
  business = (await kit.actingAsOwners()).a.businessId;
});

const requestOf = (key = newId()): OperationRequest => ({ key, bodyHash: 'body' });
const callerOf = (scope: TenantScope) => ({ scope, actorId: undefined });
const charges = () => app().get(ChargesRepository);

async function owing(amount: number) {
  const [carrierAccountId, walletId] = [await makeCarrier(business), await makeWallet(business)];
  const feeId = await inTransaction(business, (tx) =>
    charges().append(tx, { carrierAccountId, kind: 'return-fee', amount, occurredAt: new Date('2026-12-20') }),
  );
  const pay =
    (paid: number, request = requestOf()) =>
    (tx: TenantScope) =>
      app().get(PayChargesService).pay(callerOf(tx), { carrierAccountId, walletId, amount: paid }, request);
  const correct = (billed: number) => (tx: TenantScope) =>
    app()
      .get(CorrectChargeService)
      .correct(callerOf(tx), { carrierAccountId, entryId: feeId, billed, note: 'their bill' }, requestOf());
  const undo = (entryId: string) => (tx: TenantScope) =>
    app().get(UndoPaymentService).undo(callerOf(tx), { carrierAccountId, entryId, note: 'not paid' }, requestOf());
  const state = async () => {
    const scope = await scopeOf(business);
    const balance = (await ledger().balances(scope, [walletId])).get(walletId)?.balance ?? 0n;
    return [(await charges().open(scope, carrierAccountId)).amount, balance];
  };
  return { carrierAccountId, walletId, pay, correct, undo, state };
}

describe('two writes to the charges of one carrier at once', () => {
  it('two payments of the whole: the second waits, then is refused, and one leaves the wallet', async () => {
    const { pay, state } = await owing(200);
    const first = await heldTransaction(kit, business, pay(200));
    const refused = expect(inTransaction(business, pay(200))).rejects.toMatchObject({ code: C.CHARGE_ABOVE_OPEN });
    await untilWaiting(kit);
    await first.commit();

    await refused;
    expect(await state()).toEqual([0n, -200n]);
  });

  it('the second payment goes through when the first rolls back', async () => {
    const { pay, state } = await owing(200);
    const first = await heldTransaction(kit, business, pay(200));
    const second = inTransaction(business, pay(150));
    await untilWaiting(kit);
    await first.rollBack();
    await second;

    expect(await state()).toEqual([50n, -150n]);
  });

  it('one request sent twice pays once', async () => {
    const { pay, state } = await owing(200);
    const request = requestOf();
    const first = await heldTransaction(kit, business, pay(100, request));
    const second = inTransaction(business, pay(100, request));
    await untilWaiting(kit);
    await first.commit();

    expect(await second).toEqual({ id: first.result.id, isNew: false });
    expect(await state()).toEqual([100n, -100n]);
  });

  it('two corrections end at the last amount billed, not at the sum of both', async () => {
    const { correct, state } = await owing(200);
    const first = await heldTransaction(kit, business, correct(150));
    const second = inTransaction(business, correct(250));
    await untilWaiting(kit);
    await first.commit();
    await second;

    expect(await state()).toEqual([250n, 0n]);
  });

  it('a payment meets a correction downwards: it waits, then may not pay the old amount', async () => {
    const { correct, pay, state } = await owing(200);
    const correcting = await heldTransaction(kit, business, correct(150));
    const refused = expect(inTransaction(business, pay(200))).rejects.toMatchObject({ code: C.CHARGE_ABOVE_OPEN });
    await untilWaiting(kit);
    await correcting.commit();

    await refused;
    expect(await state()).toEqual([150n, 0n]);
  });

  it('two undos of one payment: the second waits, then finds it undone', async () => {
    const { pay, undo, state } = await owing(200);
    const { id } = await inTransaction(business, pay(200));
    const first = await heldTransaction(kit, business, undo(id));
    const refused = expect(inTransaction(business, undo(id))).rejects.toMatchObject({ code: C.CHARGE_ALREADY_UNDONE });
    await untilWaiting(kit);
    await first.commit();

    await refused;
    expect(await state()).toEqual([200n, 0n]);
  });

  it('a payment waits for whoever holds the carrier, and one to another carrier does not', async () => {
    const [mine, other] = [await owing(200), await owing(200)];
    const holding = await heldTransaction(kit, business, (tx) =>
      app().get(PgCarrierLock).hold(tx, mine.carrierAccountId),
    );
    await inTransaction(business, other.pay(200));
    const paying = inTransaction(business, mine.pay(200));
    await untilWaiting(kit);
    expect(await mine.state()).toEqual([200n, 0n]);
    await holding.commit();
    await paying;

    expect([await mine.state(), await other.state()]).toEqual([
      [0n, -200n],
      [0n, -200n],
    ]);
  });
});

describe('a payment and the archive of its wallet at once', () => {
  it('leaves the charges open when the archive comes first', async () => {
    const { pay, state, walletId } = await owing(200);
    const archiving = await heldTransaction(kit, business, (tx) =>
      app().get(WalletAdminService).change(callerOf(tx), walletId, { archived: true }, requestOf()),
    );
    const refused = expect(inTransaction(business, pay(200))).rejects.toMatchObject({ code: C.WALLET_ARCHIVED });
    await untilWaiting(kit);
    await archiving.commit();

    await refused;
    expect(await state()).toEqual([200n, 0n]);
  });
});
