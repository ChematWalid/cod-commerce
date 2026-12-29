import { settlementOf } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { REFUND_CASES, type RefundStep } from '../fixtures/refund-cases';
import { TX } from './corrected-returns-world';
import { refundWorld } from './refund-world';

async function owedIn(step: RefundStep): Promise<Readonly<Record<string, number>>> {
  const { refunds, rows, returnKeyOf, orderKeyOf } = refundWorld(step);
  const owed: [string, number][] = [];
  for (const row of rows) {
    for (const { returnId, amount } of await refunds.ofOrder(TX, row.id)) owed.push([returnKeyOf(returnId), amount]);
    if (row.exchangeCredit === null) continue;
    const settlement = settlementOf(row, row.exchangeCredit);
    if (settlement.state === 'due' && (await refunds.creditStands(TX, row.id))) {
      owed.push([orderKeyOf(row.id), settlement.owed]);
    }
  }
  return Object.fromEntries(owed.filter(([, amount]) => amount > 0));
}

describe('what a business owes the buyers of its returned goods (D6322, D6331)', () => {
  it.each(REFUND_CASES)('%s', async (_name, steps) => {
    const owed: unknown[] = [];
    for (const step of steps) owed.push(await owedIn(step));

    expect(owed).toEqual(steps.map((step) => step.owed));
  });

  it('names a reversed return with nothing owed, and leaves other kinds out', async () => {
    const [, steps] = REFUND_CASES.find(([name]) => name.startsWith('two returns')) ?? ['', []];
    const [, step] = steps;
    if (step === undefined) throw new Error('no case with a reversed return');
    const { refunds, rows } = refundWorld(step);

    const found = await refunds.ofOrder(TX, rows[0]?.id ?? '');

    expect(found).toMatchObject([{ amount: 0 }, { amount: 1_000 }]);
  });

  it('refuses to guess for an exchange no return was planned for', async () => {
    const { refunds } = refundWorld({ orders: {}, returns: {}, owed: {} });

    await expect(refunds.creditStands(TX, '10')).rejects.toThrow('No return was planned');
  });
});
