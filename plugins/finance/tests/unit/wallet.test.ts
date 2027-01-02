import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { correctable, postable, type Wallet } from '../../domain/wallets/wallet';

const WALLET: Wallet = { id: '7', name: null, currency: 'DZD', isDefault: true, archivedAt: null };
const ENTRY = {
  walletId: '7',
  type: 'add-cash',
  amount: 2_500,
  currency: 'DZD',
  occurredAt: new Date('2026-12-28T10:00:00Z'),
} as const;

describe('postable', () => {
  it.each([
    ['money in', 2_500],
    ['money out', -2_500],
    ['the largest amount', Number.MAX_SAFE_INTEGER],
  ])('lets %s into the ledger', (_case, amount) => {
    const entry = { ...ENTRY, amount };

    expect(postable(entry, WALLET)).toBe(entry);
  });

  it.each([
    ['0', 0],
    ['a fraction', 12.5],
    ['more than can be counted exactly', Number.MAX_SAFE_INTEGER + 1],
    ['less than can be counted exactly', -Number.MAX_SAFE_INTEGER - 1],
    ['no number', Number.NaN],
  ])('refuses %s', (_case, amount) => {
    expect(() => postable({ ...ENTRY, amount }, WALLET)).toThrow(expect.objectContaining({ code: C.INVALID_AMOUNT }));
  });

  it("refuses a currency other than the wallet's", () => {
    expect(() => postable({ ...ENTRY, currency: 'USD' }, WALLET)).toThrow(
      expect.objectContaining({ code: C.CURRENCY_MISMATCH }),
    );
  });

  it('refuses an archived wallet, and names it only for a correction, whose wallet nobody chose', () => {
    const archived = { ...WALLET, name: 'Hidden', isDefault: false, archivedAt: new Date() };
    const refusal = (wallet: object): unknown =>
      expect.objectContaining({ code: C.WALLET_ARCHIVED, details: { wallet } });

    expect(() => postable(ENTRY, archived)).toThrow(refusal({ id: '7' }));
    expect(() => correctable(ENTRY, archived)).toThrow(refusal({ id: '7', name: 'Hidden' }));
  });
});
