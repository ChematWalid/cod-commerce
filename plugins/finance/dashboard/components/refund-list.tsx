import { Day, Money, SignedMoney, RowList } from '@cod/plugin-merchant-shell/shell-api';
import { type DueEntryView, isolateName, type MemberNamesView, type RefundView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { REFUND_TEST_ID } from '../constants';
import { useWords } from '../hooks/use-words';
import type { Access } from '../model/access';
import { REFUND_ENTRY_IDS } from '../model/due-entries';
import { OrderLink } from './atoms';
import { DueHistory } from './due-history';
import { RefundElsewhere } from './refund-elsewhere';
import { RowActions } from './row-actions';

export type RefundJob =
  | { readonly kind: 'pay' | 'change'; readonly refund: RefundView }
  | { readonly kind: 'correct'; readonly refund: RefundView; readonly entry: DueEntryView };

interface RefundListProps {
  readonly rows: readonly RefundView[];
  readonly members: MemberNamesView;
  readonly access: Access;
  readonly onJob: (job: RefundJob) => void;
}

export const REFUND_LEFT = { plus: '', minus: 'finance.paid-too-much', none: '' } as const;

function Ceiling({ refund, members }: Pick<RefundListProps, 'members'> & { readonly refund: RefundView }): ReactNode {
  const { say, money, day } = useWords();
  const { ceiling, proposed, toReview } = refund;
  if (ceiling === null) return null;
  const member = ceiling.actorId === null ? undefined : members[ceiling.actorId];
  const values = {
    ...{ proposed: money(proposed), amount: money(ceiling.amount), date: day(ceiling.setAt) },
    member: isolateName(member ?? say({ id: 'finance.unknown-member' })),
  };
  return (
    <span className={`text-sm ${toReview ? 'cod-text-warning' : 'text-muted-foreground'}`}>
      {say({ id: 'finance.ceiling', values })}
    </span>
  );
}

function RefundWords({ refund, members, access, onJob }: RefundListProps & { readonly refund: RefundView }) {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <OrderLink id={refund.codOrderId} number={refund.orderNumber} />
      </span>
      <span className="text-muted-foreground text-xs">
        {i18n._(refund.returnId === null ? 'finance.for-exchange' : 'finance.for-return')} · <Day at={refund.dueAt} />
      </span>
      <Ceiling refund={refund} members={members} />
      <RefundElsewhere refund={refund} />
      <DueHistory
        entries={refund.entries}
        labelIds={REFUND_ENTRY_IDS}
        members={members}
        correctable={access.correctsRefunds ? ['payment'] : []}
        onCorrect={(entry) => {
          onJob({ kind: 'correct', refund, entry });
        }}
      />
    </div>
  );
}

type RefundActionsProps = Pick<RefundListProps, 'access' | 'onJob'> & { readonly refund: RefundView };

function RefundActions({ refund, access, onJob }: RefundActionsProps): ReactNode {
  const { i18n } = useLingui();
  const ask = (kind: 'pay' | 'change') => () => {
    onJob({ kind, refund });
  };
  return (
    <RowActions
      of={i18n._('finance.order', { number: refund.orderNumber ?? refund.codOrderId })}
      actions={[
        { isOpen: access.paysRefunds && refund.left > 0, labelId: 'finance.pay-refund', onPress: ask('pay') },
        { isOpen: access.correctsRefunds, labelId: 'finance.change-amount', onPress: ask('change') },
      ]}
    />
  );
}

export function RefundList(props: RefundListProps): ReactNode {
  return (
    <RowList
      labelId="finance.tab-to-give-back"
      testId={REFUND_TEST_ID}
      rows={props.rows}
      columns={[
        { labelId: 'finance.col-refund', cell: (refund) => <RefundWords {...props} refund={refund} /> },
        { labelId: 'finance.amount-to-refund', cell: ({ amount }) => <Money amount={amount} /> },
        { labelId: 'finance.col-paid', cell: ({ paid }) => <Money amount={paid} /> },
        { labelId: 'finance.col-left', cell: ({ left }) => <SignedMoney amount={left} words={REFUND_LEFT} /> },
        { labelId: 'finance.col-actions', cell: (refund) => <RefundActions {...props} refund={refund} /> },
      ]}
    />
  );
}
