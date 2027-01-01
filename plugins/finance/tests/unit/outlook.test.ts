import { type DueExpenseView, outlookQuerySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { parsed } from '../../api/finance-request';
import { OutlookService } from '../../application/outlook/outlook.service';
import { WalletViews } from '../../application/wallets/wallet-views.service';
import { CALLER, walletWorld } from '../fakes/wallet-world';

const NOW = new Date('2026-12-29T10:00:00Z');
const RENTS: readonly DueExpenseView[] = [
  { name: 'Rent', category: 'rent', dueOn: '2027-01-03', amount: 20_000 },
  { name: 'Rent', category: 'rent', dueOn: '2027-02-02', amount: 20_000 },
];

function merchant(expenses = RENTS) {
  const { ports, add, has } = walletWorld();
  has(add(), 30_000);
  has(add(), 5_000);
  has(add({ currency: 'EUR' }), 900);
  const between = (_scope: unknown, firstDay: string, lastDay: string) =>
    Promise.resolve({
      due: expenses.filter(({ dueOn }) => firstDay <= dueOn && dueOn <= lastDay),
      withoutWallet: 900n,
    });
  const service = new OutlookService({ expenses: { between }, wallets: new WalletViews(ports) });
  return (days: number, now = NOW) => service.view(CALLER.scope, days, now);
}

describe("what's coming", () => {
  it.each([
    [7, RENTS.slice(0, 1), '20000', '15000'],
    [30, RENTS.slice(0, 1), '20000', '15000'],
    [90, RENTS, '40000', '-5000'],
  ])('in %i days is what falls due, against the cash of the DZD wallets', async (days, due, dueTotal, cashAfter) => {
    expect(await merchant()(days)).toEqual({
      ...{ cashNow: '35000', due, dueTotal, cashAfter },
      dueWithoutWallet: '900',
    });
  });

  it("counts from today to the last day in the business's time zone", async () => {
    const dueOn = (day: string): DueExpenseView => ({ name: day, category: 'rent', dueOn: day, amount: 1 });
    const view = merchant(['2026-12-29', '2026-12-30', '2027-01-06', '2027-01-07'].map(dueOn));

    const { due } = await view(7, new Date('2026-12-29T23:30:00Z'));

    expect(due.map(({ name }) => name)).toEqual(['2026-12-30', '2027-01-06']);
  });

  it('is an empty list when nothing is due', async () => {
    expect(await merchant([])(30)).toMatchObject({ cashNow: '35000', due: [], dueTotal: '0', cashAfter: '35000' });
  });

  it.each([{ days: '8' }, { days: '' }, { days: '7.5' }, { days: ['7', '30'] }, {}, { days: '7', from: '2026-01-01' }])(
    'refuses another window: %j',
    (query) => {
      expect(() => parsed(outlookQuerySchema, query)).toThrow(
        expect.objectContaining({ code: 'finance.invalid-input' }) as Error,
      );
    },
  );

  it.each([7, 30, 90])('takes a window of %i days', (days) => {
    expect(parsed(outlookQuerySchema, { days: String(days) })).toEqual({ days });
  });
});
