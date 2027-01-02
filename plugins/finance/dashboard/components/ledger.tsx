import { type StoreScope, NameText, CountText } from '@cod/plugin-merchant-shell/shell-api';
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
import { useWords } from '../hooks/use-words';
import { isNarrowed, ledgerParamsOf, NO_LEDGER_FILTERS } from '../model/finance-search';
import { LEDGER_TYPE_IDS } from '../model/ledger-view';
import { usePages } from '../queries';
import { Day, Money, MONEY_FLOW, OrderLink, SignedMoney } from './atoms';
import { LedgerFilters } from './ledger-filters';
import { Footnote } from './footnote';
import { NothingHere, Section } from './list-states';
import { PagedList } from './paged-list';
import { type Column, RowList } from './row-list';
import { WalletName } from './wallet-name';

function Happened({ row, members }: { readonly row: LedgerRowView; readonly members: MemberNamesView }): ReactNode {
  const { i18n } = useLingui();
  const { day } = useWords();
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">{i18n._(LEDGER_TYPE_IDS[row.type])}</span>
      {row.itemName !== null && (
        <span className="text-sm">
          <NameText>{row.itemName}</NameText>
          {row.quantity !== null && (
            <>
              {' × '}
              <CountText count={row.quantity} />
            </>
          )}
        </span>
      )}
      {row.correctsPurchaseOf !== undefined && (
        <span className="text-muted-foreground text-sm">
          {i18n._('finance.corrects-purchase-of', { date: day(row.correctsPurchaseOf) })}
        </span>
      )}
      {row.codOrderId !== null && <OrderLink id={row.codOrderId} number={null} />}
      <Footnote note={row.note} memberId={row.actorId} members={members} />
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

const NO_ENTRY = <NothingHere titleId="finance.ledger-empty" />;

export function Ledger({ scope, wallets, search, change }: LedgerProps): ReactNode {
  const ledger = usePages<LedgerPageView>(scope, FINANCE_ROUTES.transactions, ledgerParamsOf(search));
  const clear = (): void => {
    change(NO_LEDGER_FILTERS);
  };
  return (
    <Section titleId="finance.ledger">
      <LedgerFilters wallets={wallets} search={search} change={change} />
      <PagedList
        list={ledger}
        empty={isNarrowed(search) ? <NothingHere titleId="finance.no-match" onClear={clear} /> : NO_ENTRY}
        above={({ totals }) => <Totals totals={totals} />}
      >
        {(rows, members) => (
          <RowList
            labelId="finance.ledger"
            testId={LEDGER_ROW_TEST_ID}
            rows={rows}
            columns={columnsOf(wallets, members)}
          />
        )}
      </PagedList>
    </Section>
  );
}
