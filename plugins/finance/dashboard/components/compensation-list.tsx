import type { CompensationView, DueEntryView, MemberNamesView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { COMPENSATION_TEST_ID } from '../constants';
import { useWords } from '../hooks/use-words';
import type { Access } from '../model/access';
import { COMPENSATION_ENTRY_IDS } from '../model/due-entries';
import { ActionButton } from './action-button';
import { Day, Money, Name, OrderLink } from './atoms';
import { DueHistory } from './due-history';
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
        <Name>{nameOf(compensation.carrierAccountId) ?? i18n._('finance.a-carrier')}</Name> ·{' '}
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
  const jobs = [
    [records && toAnswer, 'give-back', 'finance.give-it-back'],
    [corrects && toAnswer, 'keep', 'finance.keep-it'],
    [records, 'receive', 'finance.receive'],
    [(records || corrects) && !compensation.isReversed, 'expect', 'finance.expected-amount'],
  ] as const;
  const of = i18n._('finance.order', { number: compensation.orderNumber ?? compensation.codOrderId });
  return (
    <div className="flex flex-wrap gap-2">
      {jobs.map(
        ([isOpen, kind, labelId]) =>
          isOpen && (
            <ActionButton
              key={kind}
              labelId={labelId}
              of={of}
              onPress={() => {
                onJob({ kind, compensation });
              }}
            />
          ),
      )}
    </div>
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
