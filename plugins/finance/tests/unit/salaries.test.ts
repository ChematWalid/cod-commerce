import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { BookSalaryService } from '../../application/costs/book-salary.service';
import { CorrectBookedAmountService } from '../../application/costs/correct-booked-amount.service';
import { CostListsService } from '../../application/costs/cost-lists.service';
import { costWorld } from '../fakes/cost-world';
import { PAID } from '../fakes/salary-entries';
import { CALLER, newRequest } from '../fakes/wallet-world';

const SCOPE = CALLER.scope;
const note = 'paid by mistake';

async function paidOnce() {
  const world = costWorld();
  await new BookSalaryService(world.ports).book(SCOPE, PAID);
  const [entry] = world.salaries.entries;
  if (entry === undefined) throw new Error('nothing was booked');
  const corrections = new CorrectBookedAmountService(world.ports, world.salaries.booked);
  return { ...world, entry, corrections };
}

describe('correcting a salary', () => {
  it('to nothing gives the default wallet all of it back', async () => {
    const { corrections, entry, wallets, salaries, told } = await paidOnce();

    const { operation } = await corrections.correct(CALLER, entry.id, { amount: 0, note }, newRequest());

    expect(salaries.corrections).toEqual([{ aboutId: entry.id, amount: -30_000 }]);
    expect(wallets.balanceOf(entry.walletId)).toBe(0n);
    expect(wallets.entries.at(-1)).toMatchObject({ type: 'salary-correction', amount: 30_000, note });
    expect(wallets.activity.map(([change]) => change)).toEqual(['salary-corrected']);
    expect(told).toEqual([{ kind: 'salary', aboutId: entry.id, correctionId: operation?.id }]);
  });

  it("is never done by the person it was paid to, not even by sending someone else's request again", async () => {
    const { corrections, entry, salaries } = await paidOnce();
    const own = { ...CALLER, actorId: PAID.administratorId };
    const request = newRequest();

    await expect(corrections.correct(own, entry.id, { amount: 0, note }, request)).rejects.toMatchObject({
      code: C.OWN_SALARY,
    });
    expect(salaries.corrections).toEqual([]);
    await corrections.correct(CALLER, entry.id, { amount: 1, note }, newRequest());
    const sent = newRequest();
    await corrections.correct(CALLER, entry.id, { amount: 2, note }, sent);
    await expect(corrections.correct(own, entry.id, { amount: 2, note }, sent)).rejects.toMatchObject({
      code: C.OWN_SALARY,
    });
  });
});

describe('the salaries of a month', () => {
  it('name each member Team knows, and the page goes on after the last one shown', async () => {
    const { ports, memberNames } = await paidOnce();
    const lists = new CostListsService(ports);
    await new BookSalaryService(ports).book(SCOPE, { ...PAID, paymentId: '62', memberId: '72' });
    memberNames.set('72', 'Amina B');

    const { rows, next } = await lists.salaries(SCOPE, '2027-01', { limit: 2 });

    expect(rows.map(({ memberId, name, paidOn, amount }) => [memberId, name, paidOn, amount])).toEqual([
      ['72', 'Amina B', '2027-01-15', 30_000],
      ['71', null, '2027-01-15', 30_000],
    ]);
    expect(next).toBeNull();
    expect((await lists.salaries(SCOPE, '2027-01', { limit: 1 })).next).not.toBeNull();
    expect((await lists.salaries(SCOPE, '2027-02', { limit: 2 })).rows).toEqual([]);
  });

  it('are one row of the costs for the whole month, whatever day is asked for', async () => {
    const { ports } = await paidOnce();
    await new BookSalaryService(ports).book(SCOPE, { ...PAID, paymentId: '62', memberId: '72' });
    const noCosts = { ...ports, entries: { ...ports.entries, latestFirst: () => Promise.resolve([]) } };

    const day = { from: '2027-01-20', to: '2027-01-20' };
    const { rows } = await new CostListsService(noCosts).entries(SCOPE, day, { limit: 5 });

    expect(rows).toEqual([{ kind: 'salaries', category: 'salaries', month: '2027-01', amount: 60_000 }]);
  });
});
