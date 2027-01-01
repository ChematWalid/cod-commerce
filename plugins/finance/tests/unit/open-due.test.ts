import { describe, expect, it } from 'vitest';
import { OpenDueService } from '../../application/dues/open-due.service';
import { RecordDueEntryService } from '../../application/dues/record-due-entry.service';
import { dueStateOf } from '../../domain/dues/due';
import { DAY, dueWorld, type Facts, refundOrder } from '../fakes/due-world';
import { CALLER, newRequest } from '../fakes/wallet-world';

const TX = CALLER.scope;
const LATER = new Date('2026-12-20T10:00:00Z');
const back = (returnId: string, amount: number) => ({ returnId, amount, processedAt: LATER });
const ORIGINAL = refundOrder('10');
const EXCHANGE = refundOrder('11', { total: 2_500, exchangeCredit: 3_000 });

const opening = () => {
  const world = dueWorld();
  const service = new OpenDueService(world.ports);
  const refresh = (facts: Facts, id = '10') => {
    world.nowThat(facts);
    return service.refresh(TX, id);
  };
  return { ...world, refresh };
};

describe('working out the refunds of an order and its exchanges (D6331)', () => {
  it('opens one refund per return and per exchange, dated by its fact, on the store of its order', async () => {
    const { refresh, dues, told } = opening();

    const outcome = await refresh({
      family: [ORIGINAL, EXCHANGE],
      returns: { '10': [back('50', 1_000)], '11': [back('51', 2_000)] },
      standing: ['11'],
    });

    expect(outcome).toBe('posted');
    expect(told()).toEqual([
      ['10', '50', 1_000],
      ['11', '51', 2_000],
      ['11', null, 500],
    ]);
    expect(dues.map(({ storeId, dueAt }) => [storeId, dueAt])).toEqual([
      ['5', LATER],
      ['5', LATER],
      ['5', DAY],
    ]);
  });

  it('writes nothing when it is told again', async () => {
    const { refresh, told } = opening();
    const facts = { family: [ORIGINAL], returns: { '10': [back('50', 1_000)] } };
    await refresh(facts);

    expect(await refresh(facts)).toBe('repeated');
    expect(told()).toEqual([['10', '50', 1_000]]);
  });

  it('opens nothing for what is owed nothing', async () => {
    const { refresh, told } = opening();

    expect(await refresh({ family: [ORIGINAL, EXCHANGE], returns: { '10': [back('50', 0)] } })).toBe('repeated');
    expect(told()).toEqual([]);
  });

  it('adds a proposal wherever an amount changed, down to 0 and up again, on the same refund', async () => {
    const { refresh, told } = opening();
    const owing = (amount: number) => ({
      family: [ORIGINAL],
      returns: { '10': [back('50', amount), back('51', 700)] },
    });
    for (const amount of [2_500, 0, 2_500]) await refresh(owing(amount));

    expect(told()).toEqual([
      ['10', '50', 2_500, 0, 2_500],
      ['10', '51', 700],
    ]);
  });

  it('takes back what it proposed on an exchange whose credit no longer stands', async () => {
    const { refresh, told } = opening();
    await refresh({ family: [ORIGINAL, EXCHANGE], standing: ['11'] });

    await refresh({ family: [ORIGINAL, EXCHANGE] });

    expect(told()).toEqual([['11', null, 500, 0]]);
  });

  it.each([
    [500, 0, 500],
    [3_000, 500, 2_500],
  ])('after %i was paid and only %i is owed, tells that %i was paid too much', async (paid, owed, tooMuch) => {
    const { refresh, ports, wallets, dues, entriesOf } = opening();
    const owing = (amount: number) => ({ family: [ORIGINAL], returns: { '10': [back('50', amount)] } });
    await refresh(owing(3_000));
    const id = dues[0]?.id ?? '';
    const payment = { amount: paid, walletId: wallets.add(), method: 'cash', occurredAt: DAY } as const;
    await new RecordDueEntryService(ports).pay(CALLER, id, payment, newRequest());

    await refresh(owing(owed));

    expect(dueStateOf(entriesOf(id))).toEqual({
      state: 'overpaid',
      amount: owed,
      paid,
      left: -tooMuch,
      toReview: false,
    });
    expect(wallets.entries).toHaveLength(1);
  });

  it('still tells that a refund was paid too much once its order was corrected and delivered for real', async () => {
    const { refresh, ports, wallets, dues, entriesOf } = opening();
    const returnOwing = (amount: number, change = {}) => ({
      family: [{ ...ORIGINAL, ...change }],
      returns: { '10': [back('50', amount)] },
    });
    await refresh(returnOwing(2_000));
    const id = dues[0]?.id ?? '';
    const payment = { amount: 2_000, walletId: wallets.add(), method: 'cash', occurredAt: DAY } as const;
    await new RecordDueEntryService(ports).pay(CALLER, id, payment, newRequest());
    const paidTooMuch = { state: 'overpaid', amount: 0, paid: 2_000, left: -2_000, toReview: false };

    for (const change of [{ status: 'Shipped', deliveredAt: null }, {}]) {
      await refresh(returnOwing(0, change));
      expect(dueStateOf(entriesOf(id))).toEqual(paidTooMuch);
    }
    expect(wallets.entries).toHaveLength(1);
  });

  it('keeps what staff lowered or raised on one return away from the other', async () => {
    const { refresh, ports, dues, entriesOf } = opening();
    const facts = { family: [ORIGINAL], returns: { '10': [back('50', 2_000), back('51', 1_000)] } };
    await refresh(facts);
    const [first = '', second = ''] = dues.map(({ id }) => id);
    const service = new RecordDueEntryService(ports);

    for (const amount of [400, 2_000]) {
      await service.change(CALLER, first, { amount, seen: 2_000, note: 'agreed' }, newRequest());
      expect(await refresh(facts)).toBe('repeated');
      expect(dueStateOf(entriesOf(first))).toMatchObject({ amount });
      expect(entriesOf(second).map((entry) => entry.amount)).toEqual([1_000]);
    }
  });

  it('locks the whole family, then reads what is owed', async () => {
    const { refresh, locked, told, whenLocked } = opening();
    whenLocked({ family: [ORIGINAL, EXCHANGE], returns: { '10': [back('50', 700)] } });

    await refresh({ family: [ORIGINAL, EXCHANGE] }, '11');

    expect(locked).toEqual([['10', '11']]);
    expect(told()).toEqual([['10', '50', 700]]);
  });

  it('fails for an order the business does not have, so that the event is told again', async () => {
    const { refresh } = opening();

    await expect(refresh({ family: [] })).rejects.toMatchObject({ code: 'finance.refund-order-not-found' });
  });
});
