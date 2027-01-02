import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { WalletCurrency } from '@cod/shared';
import { useWallets } from '../../queries';
import type { CostAccess } from '../model/access';
import { payingOf, WITHOUT_A_WALLET } from '../model/paying';

interface PayingAsked {
  readonly scope: StoreScope | null;
  readonly access: CostAccess;
  readonly currency: WalletCurrency;
  readonly picked: string;
}

export function usePaying({ scope, access: { usesWallets }, currency, picked }: PayingAsked) {
  const answer = useWallets(usesWallets ? scope : null);
  const paying = usesWallets ? payingOf(answer.data?.wallets, currency, picked) : WITHOUT_A_WALLET;
  return { ...paying, answer, mayChoose: usesWallets };
}

export type PayingState = ReturnType<typeof usePaying>;
