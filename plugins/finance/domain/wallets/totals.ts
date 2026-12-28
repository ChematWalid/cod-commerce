import type { WalletCurrency } from '@cod/shared';
import type { Wallet } from './wallet';

export interface WalletFlow {
  readonly walletId: string;
  readonly in: bigint;
  readonly out: bigint;
}

export interface CurrencyTotal {
  readonly currency: WalletCurrency;
  readonly in: bigint;
  readonly out: bigint;
}

export function totalsByCurrency(
  flows: readonly WalletFlow[],
  wallets: readonly Pick<Wallet, 'id' | 'currency'>[],
): readonly CurrencyTotal[] {
  const flowOf = new Map(flows.map((flow) => [flow.walletId, flow]));
  const totals = new Map<WalletCurrency, CurrencyTotal>();
  for (const { id, currency } of wallets) {
    const flow = flowOf.get(id);
    if (flow === undefined) continue;
    const before = totals.get(currency) ?? { in: 0n, out: 0n };
    totals.set(currency, { currency, in: before.in + flow.in, out: before.out + flow.out });
  }
  return [...totals.values()];
}
