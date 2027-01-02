import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { NO_WALLET, walletChoicesOf } from '../model/entry';
import { useWallets } from '../queries';

const HOME_ONLY = { wallet: { labelId: 'finance.into-wallet', isHomeOnly: true } } as const;

export function useHomeWallet(scope: StoreScope | null, picked: string) {
  const answer = useWallets(scope);
  const { from, wallet } = walletChoicesOf(HOME_ONLY, { walletId: picked, toWalletId: '' }, answer.data?.wallets ?? []);
  const isNone = picked === NO_WALLET;
  return {
    ...{ answer, wallets: from, chosen: isNone ? NO_WALLET : (wallet?.id ?? '') },
    ...{ walletId: isNone ? null : (wallet?.id ?? null), isChosen: isNone || wallet !== undefined },
  };
}

export type HomeWallet = ReturnType<typeof useHomeWallet>;
