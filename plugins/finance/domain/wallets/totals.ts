import type { WalletCurrency } from '@cod/shared';
import { NO_MONEY } from '../constants';
import { LedgerWalletMissingError } from '../errors';
import type { Wallet } from './wallet';

export interface WalletFlow {
  readonly walletId: string;
  readonly in: bigint;
  readonly out: bigint;
}

export interface WalletSums {
  readonly walletId: string;
  readonly balance: bigint;
  readonly capital: bigint | null;
}

export interface CurrencyTotal {
  readonly currency: WalletCurrency;
  readonly in: bigint;
  readonly out: bigint;
}

export interface CurrencyCapital {
  readonly currency: WalletCurrency;
  readonly amount: bigint;
}

type WalletOfCurrency = Pick<Wallet, 'id' | 'currency'>;

const added = (amounts: readonly bigint[]): bigint => amounts.reduce((sum, amount) => sum + amount, NO_MONEY);

export function perWallet(flows: readonly WalletFlow[]): readonly WalletFlow[] {
  const sums = new Map<string, WalletFlow>();
  for (const { walletId, in: plus, out } of flows) {
    const sum = sums.get(walletId);
    sums.set(walletId, { walletId, in: plus + (sum?.in ?? NO_MONEY), out: out + (sum?.out ?? NO_MONEY) });
  }
  return [...sums.values()];
}

function byCurrency<T extends { readonly walletId: string }>(
  sums: readonly T[],
  wallets: readonly WalletOfCurrency[],
): readonly (readonly [WalletCurrency, readonly T[]])[] {
  const sumOf = new Map(sums.map((sum) => [sum.walletId, sum]));
  const groups = new Map<WalletCurrency, T[]>();
  for (const { id, currency } of wallets) {
    const sum = sumOf.get(id);
    if (sum === undefined) continue;
    groups.set(currency, [...(groups.get(currency) ?? []), sum]);
    sumOf.delete(id);
  }
  if (sumOf.size > 0) throw new LedgerWalletMissingError();
  return [...groups];
}

export const totalsByCurrency = (
  flows: readonly WalletFlow[],
  wallets: readonly WalletOfCurrency[],
): readonly CurrencyTotal[] =>
  byCurrency(flows, wallets).map(([currency, ofCurrency]) => ({
    currency,
    in: added(ofCurrency.map((flow) => flow.in)),
    out: added(ofCurrency.map((flow) => flow.out)),
  }));

export function capitalByCurrency(
  sums: readonly WalletSums[],
  wallets: readonly WalletOfCurrency[],
): readonly CurrencyCapital[] {
  const paidIn = sums.flatMap(({ walletId, capital }) => (capital === null ? [] : [{ walletId, capital }]));
  return byCurrency(paidIn, wallets).map(([currency, ofCurrency]) => ({
    currency,
    amount: added(ofCurrency.map(({ capital }) => capital)),
  }));
}
