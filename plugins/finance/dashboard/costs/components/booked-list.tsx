import { Day, ListToolbar, NameText, RowList, Section, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type ExpenseEntriesView, type ExpenseEntryView, FINANCE_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { ActionButton } from '../../components/action-button';
import { DayFilters } from '../../components/day-filters';
import { useEntryDialog } from '../../hooks/use-entry-dialog';
import { NothingHere, PagedList } from '../../components/list-states';
import { COST_ENTRY_TEST_ID } from '../../constants';
import { useWords } from '../../hooks/use-words';
import type { EntrySpec } from '../../model/entry';
import { categoryLabelOf } from '../../model/expense-category';
import { usePages } from '../../queries';
import type { CostAccess } from '../model/access';
import { type BookedRow, bookedRowsOf } from '../model/booked-view';
import { correctCostOf } from '../model/cost-entries';
import { dayParamsOf, EVERY_DAY, isDaysNarrowed } from '../model/costs-search';
import { Corrections, StandingAmount } from './corrections';
import { CountsFor } from './counts-for';
import { MonthName, SalaryPayments } from './salary-payments';
import type { CostsTabProps } from './tab-props';

interface BookedProps {
  readonly scope: StoreScope | null;
  readonly access: CostAccess;
  readonly onCorrect: (spec: EntrySpec) => void;
}

function BookedCost({ entry }: { readonly entry: ExpenseEntryView }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <NameText>{entry.name}</NameText>
      </span>
      <span className="text-muted-foreground text-sm">
        {categoryLabelOf(entry.category, i18n.locale)}
        <CountsFor storeId={entry.storeId} productId={entry.productId} />
      </span>
      <Corrections bookedAmount={entry.bookedAmount} corrections={entry.corrections} />
    </div>
  );
}

function What({ row, ...props }: BookedProps & { readonly row: BookedRow }): ReactNode {
  if (row.kind === 'cost') return <BookedCost entry={row} />;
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

function BookedRows({ rows, ...props }: BookedProps & { readonly rows: readonly BookedRow[] }): ReactNode {
  const correct = {
    labelId: 'finance.col-actions',
    cell: (row: BookedRow) => <CorrectCost row={row} onCorrect={props.onCorrect} />,
  };
  return (
    <RowList
      labelId="finance.booked"
      testId={COST_ENTRY_TEST_ID}
      rows={rows}
      columns={[
        { labelId: 'finance.col-cost', cell: (row) => <What {...props} row={row} /> },
        {
          labelId: 'finance.day',
          cell: (row) => (row.kind === 'cost' ? <Day at={row.dueOn} /> : <MonthName month={row.month} />),
        },
        { labelId: 'finance.amount', isEnd: true, cell: ({ amount }) => <StandingAmount amount={amount} /> },
        ...(props.access.correctsCosts ? [correct] : []),
      ]}
    />
  );
}

export function BookedList({ scope, access, search, change }: CostsTabProps): ReactNode {
  const booked = usePages<ExpenseEntriesView>(scope, FINANCE_ROUTES.expenseEntries, dayParamsOf(search));
  const { openEntry, dialog } = useEntryDialog(scope);
  const clear = (): void => {
    change(EVERY_DAY);
  };
  const empty = isDaysNarrowed(search) ? (
    <NothingHere titleId="finance.no-match" onClear={clear} />
  ) : (
    <NothingHere titleId="finance.booked-empty" />
  );
  return (
    <Section titleId="finance.booked">
      <ListToolbar>
        <DayFilters search={search} change={change} />
      </ListToolbar>
      <PagedList list={booked} empty={empty}>
        {(rows) => <BookedRows scope={scope} access={access} rows={bookedRowsOf(rows)} onCorrect={openEntry} />}
      </PagedList>
      {dialog}
    </Section>
  );
}
