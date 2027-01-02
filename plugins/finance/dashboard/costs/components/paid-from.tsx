import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { WalletView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { WalletName } from '../../components/wallet-name';
import { useWallets } from '../../queries';
import type { CostAccess } from '../model/access';

const NO_WALLETS: readonly WalletView[] = [];

export const useWalletNames = (scope: StoreScope | null, { namesWallets }: CostAccess): readonly WalletView[] =>
  useWallets(namesWallets ? scope : null).data?.wallets ?? NO_WALLETS;

interface PaidFromProps {
  readonly walletId: string | null;
  readonly wallets: readonly WalletView[];
}

export function PaidFrom({ walletId, wallets }: PaidFromProps): ReactNode {
  const { i18n } = useLingui();
  const wallet = wallets.find(({ id }) => id === walletId);
  if (wallet !== undefined) return <WalletName wallet={wallet} />;
  return i18n._(walletId === null ? 'finance.without-wallet' : 'finance.from-a-wallet');
}
