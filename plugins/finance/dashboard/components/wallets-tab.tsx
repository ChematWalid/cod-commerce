import { type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import type { WalletsView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import type { Access } from '../model/access';
import type { EntrySpec } from '../model/entry';
import { ADD_CASH, CAPITAL_IN, CAPITAL_OUT, MOVE_MONEY, NEW_WALLET, SPEND } from '../model/wallet-entries';
import { useWallets } from '../queries';
import { SignedMoney, WALLET_BALANCE } from './atoms';
import { EntryDialog } from './entry-dialog';
import type { TabProps } from './finance-screen';
import { Ledger } from './ledger';
import { Loaded, Section } from './list-states';
import { CostsLink, Outlook } from './outlook';
import { WalletCards } from './wallet-cards';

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

function WalletsAndLedger(props: TabProps & { readonly onOpen: OpenSpec }): ReactNode {
  const { scope, access, search, change, onOpen } = props;
  const answer = useWallets(scope);
  return (
    <Loaded answer={answer}>
      {({ wallets, capital }) => (
        <>
          <WalletCards wallets={wallets} access={access} onOpen={onOpen} />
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

export function WalletsTab(props: TabProps): ReactNode {
  const { scope, access } = props;
  const [open, setOpen] = useState<EntrySpec | null>(null);
  return (
    <>
      <Section titleId="finance.tab-wallets">
        <Actions access={access} onOpen={setOpen} />
      </Section>
      <WalletsAndLedger {...props} onOpen={setOpen} />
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
