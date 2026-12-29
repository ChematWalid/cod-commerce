import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type WalletView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { WALLET_TEST_ID } from '../constants';
import type { Access } from '../model/access';
import { signOf } from '../model/amount';
import type { EntrySpec } from '../model/entry';
import { archiveOf, bringBackOf, renameOf, setBalanceOf } from '../model/wallet-entries';
import { SignedMoney, WALLET_BALANCE } from './atoms';
import { WalletName } from './wallet-name';

interface CardProps {
  readonly wallet: WalletView;
  readonly access: Access;
  readonly onOpen: (spec: EntrySpec) => void;
}

type WalletAction = readonly [
  isOpen: boolean,
  labelId: string,
  specOf: (wallet: WalletView, name: string) => EntrySpec,
];

function actionsOf({ wallet, access }: CardProps): readonly WalletAction[] {
  if (wallet.isArchived === true) return [[access.archivesWallets, 'finance.bring-back', bringBackOf]];
  return [
    [access.setsBalances, 'finance.set-balance', setBalanceOf],
    [access.managesWallets, 'finance.rename', renameOf],
    [access.archivesWallets && !wallet.isDefault, 'finance.archive', archiveOf],
  ];
}

function WalletCard(props: CardProps): ReactNode {
  const { i18n } = useLingui();
  const { wallet, onOpen } = props;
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
      <div className="flex flex-wrap gap-2">
        {actionsOf(props)
          .filter(([isOpen]) => isOpen)
          .map(([, labelId, specOf]) => (
            <TapButton
              key={labelId}
              variant="outline"
              className="h-auto whitespace-normal"
              aria-label={i18n._('finance.action-on', { action: i18n._(labelId), name: isolateName(name) })}
              onClick={() => {
                onOpen(specOf(wallet, name));
              }}
            >
              {i18n._(labelId)}
            </TapButton>
          ))}
      </div>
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

interface WalletCardsProps extends Omit<CardProps, 'wallet'> {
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
