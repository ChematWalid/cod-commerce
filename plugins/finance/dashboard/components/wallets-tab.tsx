import { type StoreScope, TapButton, SignedMoney, Section } from '@cod/plugin-merchant-shell/shell-api';
import type { WalletsView, WalletView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import type { Access } from '../model/access';
import type { EntrySpec } from '../model/entry';
import { walletNowOf } from '../model/errors';
import {
  ADD_CASH,
  CAPITAL_IN,
  CAPITAL_OUT,
  MOVE_MONEY,
  NEW_WALLET,
  setBalanceOf,
  SPEND,
} from '../model/wallet-entries';
import { useWallets } from '../queries';
import { WALLET_BALANCE } from './atoms';
import { DueDialog } from './due-dialog';
import { EntryDialog } from './entry-dialog';
import { Ledger } from './ledger';
import { Loaded } from './list-states';
import { CostsLink, Outlook } from './outlook';
import type { TabProps } from './tab-props';
import { WalletCards, type WalletCardsProps } from './wallet-cards';

type OpenSpec = (spec: EntrySpec) => void;

interface ActionsProps {
  readonly access: Access;
  readonly onOpen: OpenSpec;
}

const specsFor = ({ recordsEntries, movesMoney, recordsCapital, managesWallets }: Access): readonly EntrySpec[] => [
  ...(recordsEntries ? [ADD_CASH, SPEND] : []),
  ...(movesMoney ? [MOVE_MONEY] : []),
  ...(recordsCapital ? [CAPITAL_IN, CAPITAL_OUT] : []),
  ...(managesWallets ? [NEW_WALLET] : []),
];

function Actions({ access, onOpen }: ActionsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="flex flex-wrap gap-2">
      {specsFor(access).map((spec, at) => (
        <TapButton
          key={spec.title.id}
          variant={at === 0 ? 'default' : 'outline'}
          onClick={() => {
            onOpen(spec);
          }}
        >
          {i18n._(spec.title.id)}
        </TapButton>
      ))}
    </div>
  );
}

function Capital({ capital = [] }: Pick<WalletsView, 'capital'>): ReactNode {
  const { i18n } = useLingui();
  if (capital.length === 0) return null;
  return (
    <div className="text-sm">
      <span className="text-muted-foreground">{i18n._('finance.capital')}</span>{' '}
      {capital.map(({ currency, amount }) => (
        <span key={currency} className="me-3">
          <SignedMoney amount={amount} currency={currency} words={WALLET_BALANCE} />
        </span>
      ))}
    </div>
  );
}

function WalletsAndLedger(props: TabProps & Pick<WalletCardsProps, 'onOpen' | 'onCount'>): ReactNode {
  const { scope, access, search, change, onOpen, onCount } = props;
  const answer = useWallets(scope);
  return (
    <Loaded answer={answer}>
      {({ wallets, capital }) => (
        <>
          <WalletCards wallets={wallets} access={access} onOpen={onOpen} onCount={onCount} />
          <Capital capital={capital} />
          {access.seesOutlook && <Outlook scope={scope} search={search} change={change} />}
          {access.seesBalances && <Ledger scope={scope} wallets={wallets} search={search} change={change} />}
        </>
      )}
    </Loaded>
  );
}

interface OpenEntryProps {
  readonly scope: StoreScope | null;
  readonly spec: EntrySpec;
  readonly onClose: () => void;
}

function OpenEntry(props: OpenEntryProps): ReactNode {
  return <EntryDialog {...props}>{props.spec === SPEND && <CostsLink />}</EntryDialog>;
}

interface CountDialogProps {
  readonly scope: StoreScope | null;
  readonly wallet: WalletView;
  readonly onClose: () => void;
}

function CountDialog({ scope, wallet, onClose }: CountDialogProps): ReactNode {
  const { i18n } = useLingui();
  const name = wallet.name ?? i18n._('finance.default-wallet');
  return (
    <DueDialog
      scope={scope}
      due={wallet}
      specOf={(shown) => setBalanceOf(shown, name)}
      nowOf={walletNowOf}
      onClose={onClose}
    >
      {({ balance, currency }) =>
        balance !== undefined && (
          <p className="flex flex-wrap justify-between gap-2 text-sm">
            <span className="text-muted-foreground">{i18n._('finance.balance-in-app')}</span>
            <SignedMoney amount={balance} currency={currency} words={WALLET_BALANCE} />
          </p>
        )
      }
    </DueDialog>
  );
}

export function WalletsTab(props: TabProps): ReactNode {
  const { scope, access } = props;
  const [open, setOpen] = useState<EntrySpec | null>(null);
  const [counted, setCounted] = useState<WalletView | null>(null);
  return (
    <>
      <Section titleId="finance.tab-wallets">
        <Actions access={access} onOpen={setOpen} />
      </Section>
      <WalletsAndLedger {...props} onOpen={setOpen} onCount={setCounted} />
      {counted !== null && (
        <CountDialog
          scope={scope}
          wallet={counted}
          onClose={() => {
            setCounted(null);
          }}
        />
      )}
      {open !== null && (
        <OpenEntry
          scope={scope}
          spec={open}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </>
  );
}
