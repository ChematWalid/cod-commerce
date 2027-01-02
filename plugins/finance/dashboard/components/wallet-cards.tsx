import { SignedMoney } from '@cod/plugin-merchant-shell/shell-api';
import { type WalletView, signOf } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { WALLET_TEST_ID } from '../constants';
import type { Access } from '../model/access';
import type { EntrySpec } from '../model/entry';
import { archiveOf, bringBackOf, renameOf } from '../model/wallet-entries';
import { WALLET_BALANCE } from './atoms';
import { type RowAction, RowActions } from './row-actions';
import { WalletName } from './wallet-name';

interface CardProps {
  readonly wallet: WalletView;
  readonly access: Access;
  readonly onOpen: (spec: EntrySpec) => void;
  readonly onCount: (wallet: WalletView) => void;
}

function actionsOf({ wallet, access, onOpen, onCount }: CardProps, name: string): readonly RowAction[] {
  const open = (specOf: (wallet: WalletView, name: string) => EntrySpec) => () => {
    onOpen(specOf(wallet, name));
  };
  if (wallet.isArchived === true) {
    return [{ isOpen: access.archivesWallets, labelId: 'finance.bring-back', onPress: open(bringBackOf) }];
  }
  return [
    {
      isOpen: access.setsBalances,
      labelId: 'finance.set-balance',
      onPress: () => {
        onCount(wallet);
      },
    },
    { isOpen: access.managesWallets, labelId: 'finance.rename', onPress: open(renameOf) },
    { isOpen: access.archivesWallets && !wallet.isDefault, labelId: 'finance.archive', onPress: open(archiveOf) },
  ];
}

function WalletCard(props: CardProps): ReactNode {
  const { i18n } = useLingui();
  const { wallet } = props;
  const name = wallet.name ?? i18n._('finance.default-wallet');
  return (
    <li data-testid={WALLET_TEST_ID} className="bg-card grid content-start gap-3 rounded-lg border p-4">
      <h3 className="font-medium">
        <WalletName wallet={wallet} />
      </h3>
      {wallet.balance !== undefined && (
        <p className="text-xl font-semibold">
          <SignedMoney amount={wallet.balance} currency={wallet.currency} words={WALLET_BALANCE} />
        </p>
      )}
      {wallet.balance !== undefined && signOf(wallet.balance) === 'minus' && (
        <p role="status" className="cod-text-warning text-sm">
          {i18n._('finance.overdrawn')}
        </p>
      )}
      <RowActions of={name} actions={actionsOf(props, name)} />
    </li>
  );
}

const Grid = ({ wallets, ...props }: WalletCardsProps): ReactNode => (
  <ul className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @5xl:grid-cols-3">
    {wallets.map((wallet) => (
      <WalletCard key={wallet.id} wallet={wallet} {...props} />
    ))}
  </ul>
);

export interface WalletCardsProps extends Omit<CardProps, 'wallet'> {
  readonly wallets: readonly WalletView[];
}

export function WalletCards({ wallets, ...props }: WalletCardsProps): ReactNode {
  const { i18n } = useLingui();
  const archived = wallets.filter(({ isArchived }) => isArchived === true);
  return (
    <>
      <Grid {...props} wallets={wallets.filter(({ isArchived }) => isArchived !== true)} />
      {archived.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm underline underline-offset-2">
            {i18n._('finance.archived-wallets')}
          </summary>
          <Grid {...props} wallets={archived} />
        </details>
      )}
    </>
  );
}
