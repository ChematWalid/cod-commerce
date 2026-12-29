import { describe, expect, it } from 'vitest';
import type { AmountChange } from '../../domain/dues/compensation';
import { MONEY_CASES } from '../fakes/compensation-cases';
import { compensationWorld, PAID_AT } from '../fakes/compensation-world';
import { CALLER, newRequest } from '../fakes/wallet-world';

const TOMORROW = () => new Date(Date.now() + 86_400_000);

async function lostParcel() {
  const world = compensationWorld();
  await world.cases.heardLost('l1');
  const { service, firstId, standing, walletId } = world;
  const asked: AmountChange[] = [];
  const change = (amount: number, asking: { seen?: number | null; note?: string | undefined } = {}) =>
    service.changeExpected(
      CALLER,
      firstId(),
      {
        amount,
        seen: standing().amount,
        note: 'agreed',
        requirePermissionTo: (one) => void asked.push(one),
        ...asking,
      },
      newRequest(),
    );
  const given = (amount: number, from: string | null = walletId) => ({ amount, walletId: from, occurredAt: PAID_AT });
  const giveBack = (amount: number, from: string | null = walletId, request = newRequest()) =>
    service.giveBack(CALLER, firstId(), given(amount, from), request);
  const receive = (amount: number, occurredAt = PAID_AT, request = newRequest()) =>
    service.receive(CALLER, firstId(), { amount, walletId, method: 'cash', occurredAt }, request);
  const entries = () => world.entriesOf(firstId());
  return { ...world, asked, change, given, giveBack, receive, entriesOfIt: entries };
}

describe('the money of a lost parcel (D6332)', () => {
  it.each(MONEY_CASES)('%s', async (_name, steps) => {
    const { cases } = compensationWorld();

    for (const step of steps) await step(cases);
  });
});

describe('an entry of a compensation', () => {
  it('moves the chosen wallet on the day given, tied to its order, parcel, carrier and entry', async () => {
    const { receive, giveBack, cases, service, firstId, wallets, carrierAccountId, walletId } = await lostParcel();
    const { id: received } = await receive(1_500);
    await cases.heardNotLost('l1');
    const { id: given } = await giveBack(1_000);
    const { id: corrected } = await service.correct(
      ...([CALLER, firstId(), { correctsId: given, amount: 900, note: 'typed 1 000 for 100' }, newRequest()] as const),
    );

    const about = { codOrderId: '10', parcelId: '71', carrierAccountId, storeId: '5', walletId, occurredAt: PAID_AT };
    expect(wallets.entries).toMatchObject([
      { ...about, type: 'carrier-compensation', amount: 1_500, currency: 'DZD', groupId: received, actorId: 3 },
      { ...about, type: 'carrier-compensation-returned', amount: -1_000, groupId: given },
      { ...about, type: 'carrier-compensation-returned', amount: 900, groupId: corrected, note: 'typed 1 000 for 100' },
    ]);
  });

  it('taken from the next payout is a charge of the parcel on that day, and so is its correction', async () => {
    const { receive, giveBack, cases, service, firstId, money, carrierAccountId, entriesOfIt } = await lostParcel();
    await receive(1_500);
    await cases.heardNotLost('l1');
    const { id: given } = await giveBack(1_000, null);
    const correction = { correctsId: given, amount: 900, note: 'typed 1 000 for 100' };
    const { id: corrected } = await service.correct(CALLER, firstId(), correction, newRequest());

    const about = { codOrderId: '10', parcelId: '71', carrierAccountId, storeId: '5', occurredAt: PAID_AT };
    const [charge] = money.entries;
    expect(money.entries).toMatchObject([
      { ...about, kind: 'compensation-returned', amount: 1_000, dueEntryId: given, aboutEntryId: null },
      { ...about, kind: 'compensation-correction', amount: -900, dueEntryId: corrected, aboutEntryId: charge?.id },
    ]);
    expect(entriesOfIt().at(-1)).toMatchObject({ kind: 'correction', correctsId: given, occurredAt: PAID_AT });
  });

  it('is told to the activity log on the store of the order', async () => {
    const { change, receive, giveBack, cases, service, firstId, wallets, stores } = await lostParcel();
    await change(4_000);
    const { id } = await receive(1_500);
    await cases.heardNotLost('l1');
    await giveBack(500);
    await service.keep(CALLER, firstId(), { amount: 500, note: 'they agreed' }, newRequest());
    await service.correct(CALLER, firstId(), { correctsId: id, amount: 100, note: 'typed wrong' }, newRequest());

    expect(wallets.activity.map(([what]) => what)).toEqual([
      ...['compensation-amount-changed', 'compensation-received', 'compensation-given-back'],
      ...['compensation-kept', 'compensation-corrected'],
    ]);
    expect(new Set(stores)).toEqual(new Set(['5']));
  });

  it('is written once for one request, and not dated after now', async () => {
    const { receive, giveBack, cases, given, service, firstId, wallets } = await lostParcel();
    const request = newRequest();
    const first = await receive(1_500, PAID_AT, request);
    const inFuture = { code: 'finance.date-in-future' };

    expect(await receive(1_500, PAID_AT, request)).toEqual({ id: first.id, isNew: false });
    await expect(receive(1, TOMORROW())).rejects.toMatchObject(inFuture);
    await cases.heardNotLost('l1');
    const tomorrow = { ...given(1), occurredAt: TOMORROW() };
    await expect(service.giveBack(CALLER, firstId(), tomorrow, newRequest())).rejects.toMatchObject(inFuture);
    const again = newRequest();
    await giveBack(1_000, null, again);
    await giveBack(1_000, null, again);

    expect(wallets.entries).toHaveLength(1);
    expect(await cases.standings()).toMatchObject([{ givenBack: 1_000 }]);
  });

  it('corrects a payment, money given back or money kept of this compensation, and nothing else', async () => {
    const { change, service, firstId, entriesOfIt } = await lostParcel();
    await change(4_000);
    const id = entriesOfIt()[0]?.id ?? '';
    const notFound = { code: 'finance.compensation-entry-not-found' };

    for (const correctsId of [id, '999']) {
      const correction = { correctsId, amount: 1, note: 'wrong one' };
      await expect(service.correct(CALLER, firstId(), correction, newRequest())).rejects.toMatchObject(notFound);
    }
    await expect(service.keep(CALLER, '999', { amount: 1, note: 'x' }, newRequest())).rejects.toMatchObject({
      code: 'finance.compensation-not-found',
    });
    expect(entriesOfIt()).toHaveLength(1);
  });
});

describe('correcting an entry', () => {
  it('answers with the wallet it moved, the same when the request is repeated, and none when none moved', async () => {
    const { receive, giveBack, cases, service, firstId, walletId, wallets } = await lostParcel();
    const correct = (correctsId: string, request = newRequest()) =>
      service.correct(CALLER, firstId(), { correctsId, amount: 1, note: 'typed wrong' }, request);
    const { id: received } = await receive(1_500);
    await cases.heardNotLost('l1');
    const [{ id: outOfWallet }, { id: fromPayout }] = [await giveBack(100), await giveBack(100, null)];
    const { id: kept } = await service.keep(CALLER, firstId(), { amount: 100, note: 'agreed' }, newRequest());
    const request = newRequest();

    const first = await correct(received, request);
    const written = wallets.entries.length;
    const repeated = await correct(received, request);

    expect(first).toEqual({ id: first.id, isNew: true, walletId });
    expect(repeated).toEqual({ id: first.id, isNew: false, walletId });
    expect(wallets.entries).toHaveLength(written);
    expect((await correct(outOfWallet)).walletId).toBe(walletId);
    expect([(await correct(fromPayout)).walletId, (await correct(kept)).walletId]).toEqual([null, null]);
  });
});

describe('changing what is expected', () => {
  it('writes nothing and tells nobody when the amount is the same, 0 included', async () => {
    const { change, entriesOfIt, wallets, cases } = await lostParcel();
    await change(4_000);

    expect(await change(4_000, { note: undefined })).toBeNull();
    await change(0);
    expect(await change(0, { note: undefined })).toBeNull();

    expect(entriesOfIt()).toHaveLength(2);
    expect(wallets.activity).toHaveLength(2);
    expect(await cases.standings()).toMatchObject([{ state: 'settled', amount: 0 }]);
  });

  it('raises with a first or a higher amount, and lowers with a lower one or 0', async () => {
    const { change, asked } = await lostParcel();

    for (const amount of [4_000, 4_500, 3_500, 0, 2_000]) await change(amount);

    expect(asked).toEqual(['raised', 'raised', 'lowered', 'lowered', 'raised']);
    const { change: refuse, asked: atOnce } = await lostParcel();
    await refuse(0);
    expect(atOnce).toEqual(['lowered']);
  });

  it('needs a note to go down only', async () => {
    const { change, standing } = await lostParcel();
    const required = { code: 'finance.compensation-note-required' };

    await expect(change(0, { note: undefined })).rejects.toMatchObject(required);
    await change(4_000, { note: undefined });
    await expect(change(3_500, { note: undefined })).rejects.toMatchObject(required);

    expect(standing()).toMatchObject({ amount: 4_000 });
  });

  it('writes nothing when the member may not make that change', async () => {
    const { service, firstId, change, standing, wallets } = await lostParcel();
    await change(4_000);
    const forbidden = new Error('forbidden');
    const expected = {
      ...{ amount: 3_500, seen: 4_000, note: 'agreed' },
      requirePermissionTo: () => {
        throw forbidden;
      },
    };

    await expect(service.changeExpected(CALLER, firstId(), expected, newRequest())).rejects.toBe(forbidden);

    expect(standing()).toMatchObject({ amount: 4_000 });
    expect(wallets.activity).toHaveLength(1);
  });

  it('is refused with the compensation as it is now when staff saw another amount', async () => {
    const { change, standing } = await lostParcel();
    await change(4_000);

    for (const seen of [null, 3_000]) {
      await expect(change(5_000, { seen })).rejects.toMatchObject({
        code: 'finance.compensation-changed',
        details: { compensation: { amount: 4_000, left: 4_000, orderNumber: 'N-10', state: 'owed' } },
      });
    }

    expect(standing()).toMatchObject({ amount: 4_000 });
  });
});

describe('what a compensation is judged by', () => {
  it('is read once its row is locked: the amount seen, what is left and whether the parcel is lost', async () => {
    const { change, giveBack, receive, cases, append, firstId, whenDueLocked } = await lostParcel();
    const meanwhile = (entry: Parameters<typeof append>[1]) => {
      whenDueLocked(() => append(firstId(), entry));
    };

    meanwhile({ kind: 'amount', amount: 4_000, occurredAt: PAID_AT });
    await expect(change(3_000, { seen: null })).rejects.toMatchObject({ code: 'finance.compensation-changed' });
    meanwhile({ kind: 'reversed', amount: null, occurredAt: PAID_AT });
    await receive(1_500);
    expect(await cases.standings()).toMatchObject([{ state: 'to-answer', left: 1_500 }]);
    meanwhile({ kind: 'given-back', amount: 1_000, occurredAt: PAID_AT });

    await expect(giveBack(1_500)).rejects.toMatchObject({ code: 'finance.more-than-to-answer' });
  });

  it('is locked after its carrier, as every write to the charges of a carrier', async () => {
    const { giveBack, receive, cases, money, carrierAccountId, whenDueLocked } = await lostParcel();
    await receive(1_500);
    await cases.heardNotLost('l1');
    money.steps.length = 0;
    whenDueLocked(() => money.steps.push('due'));

    await giveBack(1_500, null);

    expect(money.steps).toEqual([`carrier ${carrierAccountId}`, 'due']);
  });
});
