import type { WalletCurrency, WalletView } from '@cod/shared';
import { chosenOf, NO_WALLET, openOnes } from '../../model/entry';

export interface Paying {
  readonly wallets: readonly WalletView[];
  readonly chosen: string;
  readonly walletId: string | null | undefined;
}

export const WITHOUT_A_WALLET: Paying = { wallets: [], chosen: NO_WALLET, walletId: null };

export function payingOf(wallets: readonly WalletView[] | undefined, currency: WalletCurrency, picked: string): Paying {
  if (wallets === undefined) return { wallets: [], chosen: '', walletId: undefined };
  const inCurrency = openOnes(wallets).filter((wallet) => wallet.currency === currency);
  const wallet = picked === NO_WALLET ? undefined : chosenOf(inCurrency, picked);
  return { wallets: inCurrency, chosen: wallet?.id ?? NO_WALLET, walletId: wallet?.id ?? null };
}
