import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import {
  FINANCE_ROUTES,
  type LedgerPageView,
  type LedgerRowView,
  type LedgerTotalView,
  type MemberNamesView,
  type WalletView,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { LEDGER_ROW_TEST_ID } from '../constants';
import type { SearchState } from '../hooks/use-finance-search';
import { isNarrowed, ledgerParamsOf, NO_LEDGER_FILTERS } from '../model/finance-search';
import { LEDGER_TYPE_IDS } from '../model/ledger-view';
import { usePages } from '../queries';
import { Count, Day, Money, MONEY_FLOW, Name, OrderLink, SignedMoney } from './atoms';
import { LedgerFilters } from './ledger-filters';
import { Loaded, NothingHere, Section, ShowMore } from './list-states';
import { Member } from './member';
import { type Column, RowList } from './row-list';
import { WalletName } from './wallet-name';

function Happened({ row, members }: { readonly row: LedgerRowView; readonly members: MemberNamesView }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">{i18n._(LEDGER_TYPE_IDS[row.type])}</span>
      {row.itemName !== null && (
        <span className="text-sm">
          <Name>{row.itemName}</Name>
          {row.quantity !== null && (
            <>
              {' × '}
              <Count value={row.quantity} />
            </>
          )}
        </span>
      )}
      {row.note !== null && (
        <span className="text-muted-foreground text-sm">
          <Name>{row.note}</Name>
        </span>
      )}
      {row.codOrderId !== null && <OrderLink id={row.codOrderId} number={null} />}
      <Member id={row.actorId} members={members} />
    </div>
  );
}

const columnsOf = (
  wallets: readonly WalletView[],
  members: MemberNamesView,
): readonly [Column<LedgerRowView>, ...Column<LedgerRowView>[]] => [
  { labelId: 'finance.col-what', cell: (row) => <Happened row={row} members={members} /> },
  { labelId: 'finance.col-date', cell: (row) => <Day at={row.occurredAt} /> },
  {
    labelId: 'finance.col-wallet',
    cell: (row) => {
      const wallet = wallets.find(({ id }) => id === row.walletId);
      return wallet && <WalletName wallet={wallet} />;
    },
  },
  {
    labelId: 'finance.amount',
    isEnd: true,
    cell: ({ amount, currency }) => <SignedMoney amount={amount} currency={currency} words={MONEY_FLOW} />,
  },
];

function Totals({ totals }: { readonly totals: readonly LedgerTotalView[] }): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul aria-label={i18n._('finance.ledger-totals')} className="grid gap-1 text-sm">
      {totals.map(({ currency, in: into, out, net }) => (
        <li key={currency} className="flex flex-wrap gap-x-4 gap-y-1">
          <span>
            {i18n._('finance.flow-in')} <Money amount={into} currency={currency} />
          </span>
          <span>
            {i18n._('finance.flow-out')} <Money amount={out} currency={currency} />
          </span>
          <span className="font-semibold">
            {i18n._('finance.ledger-net')} <SignedMoney amount={net} currency={currency} words={MONEY_FLOW} />
          </span>
        </li>
      ))}
    </ul>
  );
}

interface LedgerProps extends SearchState {
  readonly scope: StoreScope | null;
  readonly wallets: readonly WalletView[];
}

export function Ledger({ scope, wallets, search, change }: LedgerProps): ReactNode {
  const ledger = usePages<LedgerPageView>(scope, FINANCE_ROUTES.transactions, ledgerParamsOf(search));
  const clear = (): void => {
    change(NO_LEDGER_FILTERS);
  };
  return (
    <Section titleId="finance.ledger">
      <LedgerFilters wallets={wallets} search={search} change={change} />
      <Loaded answer={ledger}>
        {({ pages }) => {
          const rows = pages.flatMap((page) => page.rows);
          const members = Object.assign({}, ...pages.map((page) => page.members)) as MemberNamesView;
          if (rows.length === 0) {
            return isNarrowed(search) ? (
              <NothingHere titleId="finance.no-match" onClear={clear} />
            ) : (
              <NothingHere titleId="finance.ledger-empty" />
            );
          }
          return (
            <>
              <Totals totals={pages[0]?.totals ?? []} />
              <RowList
                labelId="finance.ledger"
                testId={LEDGER_ROW_TEST_ID}
                rows={rows}
                columns={columnsOf(wallets, members)}
              />
              <ShowMore pages={ledger} />
            </>
          );
        }}
      </Loaded>
    </Section>
  );
}
