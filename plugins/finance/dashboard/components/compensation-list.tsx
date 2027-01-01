import { NameText } from '@cod/plugin-merchant-shell/shell-api';
import type { CompensationView, DueEntryView, MemberNamesView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { COMPENSATION_TEST_ID } from '../constants';
import { useWords } from '../hooks/use-words';
import type { Access } from '../model/access';
import { COMPENSATION_ENTRY_IDS } from '../model/due-entries';
import { Day, Money, OrderLink } from './atoms';
import { DueHistory } from './due-history';
import { RowActions } from './row-actions';
import { type Column, RowList } from './row-list';

export type CompensationJob =
  | { readonly kind: 'expect' | 'receive' | 'give-back' | 'keep'; readonly compensation: CompensationView }
  | { readonly kind: 'correct'; readonly compensation: CompensationView; readonly entry: DueEntryView };

export interface CompensationListProps {
  readonly rows: readonly CompensationView[];
  readonly members: MemberNamesView;
  readonly access: Access;
  readonly nameOf: (carrierId: string) => string | undefined;
  readonly onJob: (job: CompensationJob) => void;
}

type RowProps = Omit<CompensationListProps, 'rows'> & { readonly compensation: CompensationView };

const CORRECTABLE = ['payment', 'given-back', 'kept'] as const;

function ParcelWords({ compensation, members, access, nameOf, onJob }: RowProps): ReactNode {
  const { i18n } = useLingui();
  const { money } = useWords();
  const { received, isReversed, amount } = compensation;
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <OrderLink id={compensation.codOrderId} number={compensation.orderNumber} />
      </span>
      <span className="text-muted-foreground text-xs">
        <NameText>{nameOf(compensation.carrierAccountId) ?? i18n._('finance.a-carrier')}</NameText> ·{' '}
        {i18n._('finance.lost-on')} <Day at={compensation.lostAt} />
      </span>
      {isReversed && received > 0 && (
        <span className="cod-text-warning text-sm">
          {i18n._('finance.not-lost-received', { amount: money(received) })}
        </span>
      )}
      {!isReversed && amount === null && (
        <span className="cod-text-warning text-sm">{i18n._('finance.enter-expected')}</span>
      )}
      <DueHistory
        entries={compensation.entries}
        labelIds={COMPENSATION_ENTRY_IDS}
        members={members}
        correctable={access.correctsCompensations ? CORRECTABLE : []}
        onCorrect={(entry) => {
          onJob({ kind: 'correct', compensation, entry });
        }}
      />
    </div>
  );
}

const isToAnswer = ({ isReversed, left }: CompensationView): boolean => isReversed && (left ?? 0) > 0;

function CompensationActions({ compensation, access, onJob }: RowProps): ReactNode {
  const { i18n } = useLingui();
  const { recordsCompensations: records, correctsCompensations: corrects } = access;
  const toAnswer = isToAnswer(compensation);
  const isExpected = (records || corrects) && !compensation.isReversed;
  const ask = (kind: Exclude<CompensationJob['kind'], 'correct'>) => () => {
    onJob({ kind, compensation });
  };
  return (
    <RowActions
      of={i18n._('finance.order', { number: compensation.orderNumber ?? compensation.codOrderId })}
      actions={[
        { isOpen: records && toAnswer, labelId: 'finance.give-it-back', onPress: ask('give-back') },
        { isOpen: corrects && toAnswer, labelId: 'finance.keep-it', onPress: ask('keep') },
        { isOpen: records, labelId: 'finance.receive', onPress: ask('receive') },
        { isOpen: isExpected, labelId: 'finance.expected-amount', onPress: ask('expect') },
      ]}
    />
  );
}

const amountCell = (amount: number | null): ReactNode => (amount === null ? '—' : <Money amount={amount} />);

export function CompensationList({ rows, ...props }: CompensationListProps): ReactNode {
  const columns: readonly [Column<CompensationView>, ...Column<CompensationView>[]] = [
    { labelId: 'finance.col-parcel', cell: (row) => <ParcelWords {...props} compensation={row} /> },
    { labelId: 'finance.expected-amount', cell: ({ amount }) => amountCell(amount) },
    { labelId: 'finance.entry-received', cell: ({ received }) => <Money amount={received} /> },
    { labelId: 'finance.col-left', cell: ({ left }) => amountCell(left) },
    { labelId: 'finance.col-actions', cell: (row) => <CompensationActions {...props} compensation={row} /> },
  ];
  return <RowList labelId="finance.tab-lost-parcels" testId={COMPENSATION_TEST_ID} rows={rows} columns={columns} />;
}
