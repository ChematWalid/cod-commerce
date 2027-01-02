import { NameText } from '@cod/plugin-merchant-shell/shell-api';
import type { WalletView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

export function WalletName({ wallet }: { readonly wallet: Pick<WalletView, 'name'> }): ReactNode {
  const { i18n } = useLingui();
  return <NameText>{wallet.name ?? i18n._('finance.default-wallet')}</NameText>;
}
