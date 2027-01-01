import { describe, expect, it } from 'vitest';
import { RecordDueEntryService } from '../../application/dues/record-due-entry.service';
import { dueStateOf } from '../../domain/dues/due';
import { DAY, dueWorld } from '../fakes/due-world';
import { CALLER, newRequest } from '../fakes/wallet-world';

const JANUARY = new Date('2026-01-15T10:00:00Z');
const desk = (amount = 500) => {
  const world = dueWorld();
  const service = new RecordDueEntryService(world.ports);
  const walletId = world.wallets.add();
  const due = world.owed(amount);
  const pay = (paid: number, change = {}, request = newRequest()) =>
    service.pay(CALLER, due.id, { amount: paid, walletId, method: 'cash', occurredAt: DAY, ...change }, request);
  const correct = (correctsId: string, taken: number, request = newRequest()) =>
    service.correct(CALLER, due.id, { correctsId, amount: taken, note: 'typed twice' }, request);
  const change = (agreed: number, seen = amount, request = newRequest()) =>
    service.change(CALLER, due.id, { amount: agreed, seen, note: 'agreed on the phone' }, request);
  const standing = () => dueStateOf(world.entriesOf(due.id));
  return { ...world, service, due, walletId, pay, correct, change, standing };
};

describe('paying a refund', () => {
  it('leaves the wallet on the day it was paid, tied to its order and its entry', async () => {
    const { pay, walletId, wallets, stores, standing } = desk();

    const { id } = await pay(200, { note: 'half of it' });
    await pay(300);

    expect(standing()).toMatchObject({ state: 'settled', paid: 500, left: 0 });
    expect(wallets.balanceOf(walletId)).toBe(-500n);
    expect(wallets.entries[0]).toMatchObject({
      ...{ type: 'buyer-refund', amount: -200, currency: 'DZD', occurredAt: DAY, groupId: id, note: 'half of it' },
      ...{ storeId: '5', codOrderId: '10', actorId: 3 },
    });
    expect(wallets.activity).toEqual([
      ['refund-paid', id],
      ['refund-paid', expect.any(String)],
    ]);
    expect(stores).toEqual(['5', '5']);
  });

  it('is never more than what is left, and one request is one payment', async () => {
    const { pay, wallets, entriesOf, due } = desk();
    const request = newRequest();

    await expect(pay(501)).rejects.toMatchObject({ code: 'finance.more-than-owed' });
    const first = await pay(500, {}, request);
    const again = await pay(500, {}, request);

    expect(again).toEqual({ id: first.id, isNew: false });
    await expect(pay(1)).rejects.toMatchObject({ code: 'finance.more-than-owed' });
    expect(wallets.entries).toHaveLength(1);
    expect(entriesOf(due.id)).toHaveLength(2);
  });

  it('is not dated after now', async () => {
    const { pay, wallets } = desk();

    const tomorrow = new Date(Date.now() + 86_400_000);

    await expect(pay(100, { occurredAt: tomorrow })).rejects.toMatchObject({ code: 'finance.date-in-future' });
    expect(wallets.entries).toEqual([]);
  });

  it('needs a refund of the business', async () => {
    const { service, walletId } = desk();
    const payment = { amount: 1, walletId, method: 'cash', occurredAt: DAY } as const;

    await expect(service.pay(CALLER, '999', payment, newRequest())).rejects.toMatchObject({
      code: 'finance.refund-not-found',
    });
  });
});

describe('correcting a payment', () => {
  it('puts the money back in its wallet on the day of the payment, and the first row stays', async () => {
    const { pay, correct, wallets, walletId, entriesOf, due, standing } = desk();
    const { id } = await pay(500, { occurredAt: JANUARY });
    const before = entriesOf(due.id).slice(0, 2);

    const { id: correctionId } = await correct(id, 200);

    expect(standing()).toMatchObject({ state: 'owed', paid: 300, left: 200 });
    expect(wallets.entries.at(-1)).toMatchObject({
      ...{ type: 'buyer-refund', amount: 200, walletId, occurredAt: JANUARY, groupId: correctionId },
    });
    expect(entriesOf(due.id).at(-1)).toMatchObject({ kind: 'correction', correctsId: id, occurredAt: JANUARY });
    expect(entriesOf(due.id).slice(0, 2)).toEqual(before);
    expect(wallets.activity.at(-1)).toEqual(['refund-payment-corrected', correctionId]);
  });

  it('takes off at most what the payment still holds', async () => {
    const { pay, correct } = desk();
    const { id } = await pay(300);
    await pay(200);
    await correct(id, 200);

    await expect(correct(id, 101)).rejects.toMatchObject({ code: 'finance.correction-above-payment' });
    await correct(id, 100);
  });

  it('names a payment of this refund, not another entry', async () => {
    const { correct, entriesOf, due } = desk();
    const [proposal] = entriesOf(due.id);

    for (const id of ['999', proposal?.id ?? '']) {
      await expect(correct(id, 1)).rejects.toMatchObject({ code: 'finance.refund-payment-not-found' });
    }
  });
});

describe('changing the amount of a refund (D6324)', () => {
  it('goes down and back up to what was proposed, no further, and moves no money', async () => {
    const { change, standing, wallets } = desk();

    await change(300);
    expect(standing()).toMatchObject({ amount: 300, left: 300 });
    await change(500);
    expect(standing()).toMatchObject({ amount: 500, left: 500 });

    await expect(change(501)).rejects.toMatchObject({ code: 'finance.refund-above-proposal' });
    expect(wallets.entries).toEqual([]);
    expect(wallets.activity.map(([what]) => what)).toEqual(['refund-amount-changed', 'refund-amount-changed']);
  });

  it('is never below what was paid', async () => {
    const { change, pay, standing } = desk();
    await pay(200);

    await expect(change(199)).rejects.toMatchObject({ code: 'finance.refund-below-paid' });
    await change(200);

    expect(standing()).toMatchObject({ state: 'settled', left: 0 });
  });

  it('may always be the full amount, also below what was paid', async () => {
    const { change, pay, standing, append, due } = desk();
    await pay(500);
    append(due.id, { kind: 'proposal', amount: 100, occurredAt: DAY });

    await change(100, 100);

    expect(standing()).toMatchObject({ state: 'overpaid', amount: 100, left: -400 });
  });
});
