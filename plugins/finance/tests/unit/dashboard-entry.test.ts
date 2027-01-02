import { FINANCE_ERROR_CODES as C, type WalletView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  type EntryFields,
  type EntryForm,
  firstForm,
  NO_WALLET,
  readEntry,
  walletChoicesOf,
} from '../../dashboard/model/entry';
import { FinanceApiError, walletNowOf } from '../../dashboard/model/errors';
import { ADD_CASH, MOVE_MONEY, setBalanceOf } from '../../dashboard/model/wallet-entries';

const NOW = new Date(2026, 11, 5, 9, 7);
const wallet = (id: string, change: Partial<WalletView> = {}): WalletView => ({
  ...{ id, name: `W${id}`, currency: 'DZD', isDefault: false, isArchived: false },
  ...change,
});
const WALLETS = [
  wallet('1', { isArchived: true }),
  wallet('2', { currency: 'USD' }),
  wallet('3'),
  wallet('4', { isDefault: true, name: null }),
];
const read = (fields: EntryFields, change: Partial<EntryForm> = {}) => {
  const form = { ...firstForm(fields, NOW), ...change };
  return readEntry(fields, form, walletChoicesOf(fields, form, WALLETS));
};

describe('a form that moves money', () => {
  it('starts on the default wallet and offers no archived one', () => {
    const { from, wallet: chosen } = walletChoicesOf(ADD_CASH.fields, { walletId: '', toWalletId: '' }, WALLETS);

    expect(from.map(({ id }) => id)).toEqual(['2', '3', '4']);
    expect(chosen?.id).toBe('4');
  });

  it("reads the amount in the chosen wallet's currency", () => {
    const { entry, problems } = read(ADD_CASH.fields, { walletId: '2', amount: '12.5' });

    expect([entry.amount, entry.walletId, problems]).toEqual([1_250, '2', {}]);
    expect(read(ADD_CASH.fields, { walletId: '3', amount: '12.5' }).problems).toEqual({
      amount: 'finance.amount-invalid',
    });
  });

  it('moves money only to another wallet of the same currency', () => {
    const [home, foreign] = ['3', '2'].map((walletId) =>
      walletChoicesOf(MOVE_MONEY.fields, { walletId, toWalletId: '3' }, WALLETS),
    );

    expect(home?.to.map(({ id }) => id)).toEqual(['4']);
    expect(read(MOVE_MONEY.fields, { walletId: '2', amount: '1' }).problems).toEqual({
      target: 'finance.target-needed',
    });
    expect(foreign?.target).toBeUndefined();
  });

  it('refuses 0, except where 0 is an answer', () => {
    const { fields } = setBalanceOf(wallet('3'), 'W3');

    expect(read(ADD_CASH.fields, { amount: '0' }).problems).toEqual({ amount: 'finance.amount-needed' });
    expect(read(fields, { amount: '0', note: 'empty' }).problems).toEqual({});
  });

  it('sends the balance it showed, also after a refusal brought a new one', () => {
    const shown = { ...wallet('3'), balance: '10000' };
    const refusal = new FinanceApiError(409, C.BALANCE_CHANGED, { wallet: { id: '3', balance: '8000' } });
    const bodyOf = (seen: WalletView) => {
      const { fields, write } = setBalanceOf(seen, 'W3');
      return write(read(fields, { amount: '9500', note: 'counted' }).entry).body;
    };

    expect(bodyOf(shown)).toEqual({ actual: 9_500, seen: '10000', note: 'counted' });
    expect(bodyOf({ ...shown, ...walletNowOf(refusal) })).toMatchObject({ seen: '8000' });
  });

  it('asks for a note that says why, and sends none when it may stay empty', () => {
    expect(read({ note: 'needed' }, { note: '  ' }).problems).toEqual({ note: 'finance.note-needed' });
    expect(read({ note: 'free' }).entry.note).toBeUndefined();
  });

  it('takes "no wallet" only as a choice, never as a missing one', () => {
    const fields = { wallet: { labelId: 'x', isHomeOnly: true, noneId: 'y' } } as const;
    const form = { ...firstForm(fields, NOW) };

    expect(read(fields, { walletId: NO_WALLET })).toMatchObject({ entry: { walletId: null }, problems: {} });
    expect(readEntry(fields, form, walletChoicesOf(fields, form, [])).problems).toEqual({
      wallet: 'finance.wallet-needed',
    });
  });

  it('keeps the minute the form was opened, so a repeated save is the same request', () => {
    const fields = { when: true } as const;

    expect(firstForm(fields, NOW).occurredAt).toBe('2026-12-05T09:07');
    expect(read(fields).entry.occurredAt).toBe(NOW.toISOString());
    expect(read(fields, { occurredAt: '' }).problems).toEqual({ when: 'finance.when-needed' });
  });
});
