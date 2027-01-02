import { Day, ListToolbar, NameText, RowList, Section, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import {
  categoryLabelOf,
  type ExpenseEntriesView,
  type ExpenseEntryView,
  FINANCE_ROUTES,
  type MemberNamesView,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { ActionButton } from '../../components/action-button';
import { DayFilters } from '../../components/day-filters';
import { Footnote } from '../../components/footnote';
import { useEntryDialog } from '../../hooks/use-entry-dialog';
import { NothingHere, PagedList } from '../../components/list-states';
import { COST_ENTRY_TEST_ID } from '../../constants';
import { useWords } from '../../hooks/use-words';
import type { EntrySpec } from '../../model/entry';
import { usePages } from '../../queries';
import type { CostAccess } from '../model/access';
import { type BookedRow, bookedRowsOf } from '../model/booked-view';
import { correctCostOf } from '../model/cost-entries';
import { type CostsSearch, entryParamsOf, EVERY_DAY, isDaysNarrowed } from '../model/costs-search';
import { Corrections, StandingAmount } from './corrections';
import { CountsFor } from './counts-for';
import { MonthName, SalaryPayments } from './salary-payments';
import type { CostsTabProps } from './tab-props';

interface BookedProps {
  readonly scope: StoreScope | null;
  readonly access: CostAccess;
  readonly onCorrect: (spec: EntrySpec) => void;
}

interface WithMembers extends BookedProps {
  readonly members: MemberNamesView;
}

interface BookedCostProps {
  readonly entry: ExpenseEntryView;
  readonly members: MemberNamesView;
}

function BookedCost({ entry, members }: BookedCostProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <NameText>{entry.name}</NameText>
      </span>
      <span className="text-muted-foreground text-sm">
        {categoryLabelOf(entry.category, i18n.locale)}
        <CountsFor {...entry} />
      </span>
      <Footnote note={null} memberId={entry.actorId} members={members} />
      <Corrections bookedAmount={entry.bookedAmount} corrections={entry.corrections} members={members} />
    </div>
  );
}

function What({ row, members, ...props }: WithMembers & { readonly row: BookedRow }): ReactNode {
  if (row.kind === 'cost') return <BookedCost entry={row} members={members} />;
  return <SalaryPayments {...props} month={row.month} />;
}

function CorrectCost({ row, onCorrect }: Pick<BookedProps, 'onCorrect'> & { readonly row: BookedRow }): ReactNode {
  const { day, list } = useWords();
  if (row.kind !== 'cost') return null;
  const name = list([row.name, day(row.dueOn)]);
  return (
    <ActionButton
      labelId="finance.correct"
      of={name}
      onPress={() => {
        onCorrect(correctCostOf(row, name));
      }}
    />
  );
}

function BookedRows({ rows, ...props }: WithMembers & { readonly rows: readonly BookedRow[] }): ReactNode {
  const correct = (row: BookedRow): ReactNode => <CorrectCost row={row} onCorrect={props.onCorrect} />;
  return (
    <RowList
      labelId="finance.booked"
      testId={COST_ENTRY_TEST_ID}
      rows={rows}
      {...(props.access.correctsCosts && { actions: correct })}
      columns={[
        { labelId: 'finance.col-cost', cell: (row) => <What {...props} row={row} /> },
        {
          labelId: 'finance.day',
          cell: (row) => (row.kind === 'cost' ? <Day at={row.dueOn} /> : <MonthName month={row.month} />),
        },
        { labelId: 'finance.amount', isEnd: true, cell: ({ amount }) => <StandingAmount amount={amount} /> },
      ]}
    />
  );
}

export const useBooked = (scope: StoreScope | null, search: CostsSearch) =>
  usePages<ExpenseEntriesView>(scope, FINANCE_ROUTES.expenseEntries, entryParamsOf(search));

export function BookedEntries(props: CostsTabProps & { readonly emptyId: string }): ReactNode {
  const { scope, access, search, change, emptyId } = props;
  const { openEntry, dialog } = useEntryDialog(scope);
  const clear = (): void => {
    change(EVERY_DAY);
  };
  const empty = isDaysNarrowed(search) ? (
    <NothingHere titleId="finance.no-match" onClear={clear} />
  ) : (
    <NothingHere titleId={emptyId} />
  );
  return (
    <>
      <ListToolbar>
        <DayFilters search={search} change={change} />
      </ListToolbar>
      <PagedList list={useBooked(scope, search)} empty={empty}>
        {(rows, members) => (
          <BookedRows scope={scope} access={access} rows={bookedRowsOf(rows)} members={members} onCorrect={openEntry} />
        )}
      </PagedList>
      {dialog}
    </>
  );
}

export function BookedList(props: CostsTabProps): ReactNode {
  return (
    <Section titleId="finance.booked">
      <BookedEntries {...props} emptyId="finance.booked-empty" />
    </Section>
  );
}
