import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { FINANCE_ROUTES, REFUND_STATES, type RefundState, type RefundsView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { changeRefundOf, correctRefundOf, payRefundOf } from '../model/due-entries';
import { refundNowOf } from '../model/errors';
import { membersOf, usePages } from '../queries';
import { Money, SignedMoney } from './atoms';
import { EntryDialog } from './entry-dialog';
import type { TabProps } from './finance-screen';
import { Loaded, NothingHere, Section, ShowMore } from './list-states';
import { REFUND_LEFT, type RefundJob, RefundList } from './refund-list';
import { StateTabs } from './state-tabs';

const STATE_IDS: Readonly<Record<RefundState, string>> = {
  owed: 'finance.refunds-owed',
  overpaid: 'finance.refunds-overpaid',
  settled: 'finance.refunds-settled',
  'to-review': 'finance.refunds-to-review',
};
const EMPTY_IDS: Readonly<Record<RefundState, string>> = {
  owed: 'finance.no-refunds-owed',
  overpaid: 'finance.no-refunds-overpaid',
  settled: 'finance.no-refunds-settled',
  'to-review': 'finance.no-refunds-to-review',
};

const specOf = (job: RefundJob) => {
  if (job.kind === 'correct') return correctRefundOf(job.refund, job.entry);
  return job.kind === 'pay' ? payRefundOf(job.refund) : changeRefundOf(job.refund);
};

interface RefundDialogProps {
  readonly scope: StoreScope | null;
  readonly job: RefundJob;
  readonly onClose: () => void;
}

function RefundDialog({ scope, job, onClose }: RefundDialogProps): ReactNode {
  const { i18n } = useLingui();
  const [refund, setRefund] = useState(job.refund);
  return (
    <EntryDialog
      scope={scope}
      spec={specOf({ ...job, refund })}
      onClose={onClose}
      onRefused={(error) => {
        setRefund(refundNowOf(error) ?? refund);
      }}
    >
      {job.kind === 'change' && (
        <p role="status" className="text-sm">
          {i18n._('finance.worked-out')} <Money amount={refund.proposed} /> · {i18n._('finance.col-paid')}{' '}
          <Money amount={refund.paid} />
        </p>
      )}
    </EntryDialog>
  );
}

interface RefundPagesProps extends Pick<TabProps, 'scope' | 'access'> {
  readonly state: RefundState;
  readonly onJob: (job: RefundJob) => void;
}

function RefundPages({ scope, access, state, onJob }: RefundPagesProps): ReactNode {
  const { i18n } = useLingui();
  const refunds = usePages<RefundsView>(scope, FINANCE_ROUTES.refunds, { state });
  return (
    <Loaded answer={refunds}>
      {({ pages }) => {
        const [rows, total] = [pages.flatMap((page) => page.rows), pages[0]?.total ?? null];
        if (rows.length === 0) return <NothingHere titleId={EMPTY_IDS[state]} />;
        return (
          <>
            {total !== null && state !== 'settled' && (
              <p className="text-sm font-semibold">
                {i18n._('finance.total')} <SignedMoney amount={total} words={REFUND_LEFT} />
              </p>
            )}
            <RefundList rows={rows} members={membersOf(pages)} access={access} onJob={onJob} />
            <ShowMore pages={refunds} />
          </>
        );
      }}
    </Loaded>
  );
}

export function RefundsTab({ scope, access, search, change }: TabProps): ReactNode {
  const state = search.refunds ?? 'owed';
  const [job, setJob] = useState<RefundJob | null>(null);
  const show = (next: RefundState | undefined): void => {
    change({ refunds: next });
  };
  const close = (): void => {
    setJob(null);
  };
  return (
    <Section titleId="finance.tab-to-give-back">
      <StateTabs
        labelId="finance.refund-states"
        states={REFUND_STATES}
        labelIds={STATE_IDS}
        shown={state}
        onShow={show}
      />
      <RefundPages scope={scope} access={access} state={state} onJob={setJob} />
      {job !== null && <RefundDialog scope={scope} job={job} onClose={close} />}
    </Section>
  );
}
