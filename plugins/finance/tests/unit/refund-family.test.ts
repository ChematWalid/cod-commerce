import { describe, expect, it } from 'vitest';
import { DueListService } from '../../application/dues/due-list.service';
import { OpenDueService } from '../../application/dues/open-due.service';
import { RecordDueEntryService } from '../../application/dues/record-due-entry.service';
import { DAY, dueWorld, type Facts, refundOrder } from '../fakes/due-world';
import { CALLER, newRequest } from '../fakes/wallet-world';

const ORDER = refundOrder('10');
const EXCHANGE = refundOrder('11', { total: 2_500, exchangeCredit: 3_000 });
const back = (returnId: string, amount: number) => ({ returnId, amount, processedAt: DAY });
const MORE_THAN_OWED = { code: 'finance.more-than-owed' };

function desk() {
  const world = dueWorld();
  const [opening, entries] = [new OpenDueService(world.ports), new RecordDueEntryService(world.ports)];
  const walletId = world.wallets.add();
  const hear = async (facts: Facts): Promise<void> => {
    world.nowThat(facts);
    await opening.refresh(CALLER.scope, '10');
  };
  const refundOf = (returnId: string | null): string => world.dues.find((due) => due.returnId === returnId)?.id ?? '';
  const pay = (returnId: string | null, amount: number) =>
    entries.pay(CALLER, refundOf(returnId), { amount, walletId, method: 'cash', occurredAt: DAY }, newRequest());
  const correct = (returnId: string | null, correctsId: string, amount: number) =>
    entries.correct(CALLER, refundOf(returnId), { correctsId, amount, note: 'never given' }, newRequest());
  const rows = async () =>
    (await new DueListService(world.ports).refunds(CALLER.scope, 'owed', { limit: 20 })).rows.map((row) => [
      ...[row.returnId, row.state, row.left, row.heldElsewhere, row.countedElsewhere],
    ]);
  const given = () => -world.wallets.balanceOf(walletId);
  return { ...world, hear, pay, correct, rows, given };
}

async function paidThenCameBackAgain(amount: number) {
  const it = desk();
  await it.hear({ family: [ORDER], returns: { '10': [back('1', 2_000)] } });
  const { id: paymentId } = await it.pay('1', 2_000);
  await it.hear({ family: [ORDER], returns: { '10': [back('1', 0), back('2', amount)] } });
  return { ...it, paymentId };
}

describe('the refunds of one order, its returns and its exchanges (D6346)', () => {
  it('give nothing more for goods already paid for on a return that was reversed', async () => {
    const { pay, rows, given } = await paidThenCameBackAgain(2_000);

    await expect(pay('2', 2_000)).rejects.toMatchObject({
      ...MORE_THAN_OWED,
      details: { refund: { proposed: 2_000, left: 0, heldElsewhere: 2_000 } },
    });
    await expect(pay('2', 1)).rejects.toMatchObject(MORE_THAN_OWED);

    expect(given()).toBe(2_000n);
    expect(await rows()).toEqual([
      ['1', 'overpaid', -2_000, 0, 2_000],
      ['2', 'settled', 0, 2_000, 0],
    ]);
  });

  it('give the rest when more is owed than was already given', async () => {
    const { pay, given } = await paidThenCameBackAgain(3_000);

    await expect(pay('2', 1_001)).rejects.toMatchObject(MORE_THAN_OWED);
    await pay('2', 1_000);
    await expect(pay('2', 1)).rejects.toMatchObject(MORE_THAN_OWED);

    expect(given()).toBe(3_000n);
  });

  it('count what was given on an exchange that came back', async () => {
    const { hear, pay, given } = desk();
    await hear({ family: [ORDER, EXCHANGE], standing: ['11'] });
    await pay(null, 500);
    await hear({ family: [ORDER, EXCHANGE], returns: { '10': [back('1', 3_000)] } });

    await expect(pay('1', 2_501)).rejects.toMatchObject(MORE_THAN_OWED);
    await pay('1', 2_500);

    expect(given()).toBe(3_000n);
  });

  it('may be paid again by as much as a payment is corrected', async () => {
    const { pay, correct, paymentId, given } = await paidThenCameBackAgain(2_000);

    await correct('1', paymentId, 500);

    await expect(pay('2', 501)).rejects.toMatchObject(MORE_THAN_OWED);
    await pay('2', 500);
    expect(given()).toBe(2_000n);
  });

  it('take what was given too much off once, not off each of them', async () => {
    const { hear, pay, given } = await paidThenCameBackAgain(2_000);
    await hear({ family: [ORDER], returns: { '10': [back('1', 0), back('2', 2_000), back('3', 1_000)] } });

    await pay('3', 1_000);
    await expect(pay('2', 1)).rejects.toMatchObject(MORE_THAN_OWED);

    expect(given()).toBe(3_000n);
  });

  it('are read again once the family is locked', async () => {
    const { hear, pay, locked, whenLocked, append, dues } = desk();
    await hear({ family: [ORDER, EXCHANGE], returns: { '10': [back('1', 2_000)] } });
    const [due] = dues;
    locked.length = 0;
    whenLocked({ family: [ORDER, EXCHANGE] }, () => {
      append(due?.id ?? '', { kind: 'proposal', amount: 500, occurredAt: DAY });
    });

    await expect(pay('1', 501)).rejects.toMatchObject(MORE_THAN_OWED);

    expect(locked).toEqual([['10', '11']]);
  });
});
