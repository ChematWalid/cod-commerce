import type { WalletView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { Name } from './atoms';

export function WalletName({ wallet }: { readonly wallet: Pick<WalletView, 'name'> }): ReactNode {
  const { i18n } = useLingui();
  return <Name>{wallet.name ?? i18n._('finance.default-wallet')}</Name>;
}
