import { TabBar } from '@cod/plugin-merchant-shell/shell-api';
import { FINANCE_ROUTES, REFUND_STATES, type RefundState, type RefundsView, type RefundView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { changeRefundOf, correctRefundOf, payRefundOf } from '../model/due-entries';
import { refundNowOf } from '../model/errors';
import { usePages } from '../queries';
import { Money, SignedMoney } from './atoms';
import { DueDialog } from './due-dialog';
import { NothingHere, Section } from './list-states';
import { PagedList } from './paged-list';
import { RefundElsewhere } from './refund-elsewhere';
import { REFUND_LEFT, type RefundJob, RefundList } from './refund-list';
import type { TabProps } from './tab-props';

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

const specOf = (job: RefundJob, refund: RefundView) => {
  if (job.kind === 'correct') return correctRefundOf(refund, job.entry);
  return job.kind === 'pay' ? payRefundOf(refund) : changeRefundOf(refund);
};

function RefundFigures({ refund }: { readonly refund: RefundView }): ReactNode {
  const { i18n } = useLingui();
  return (
    <p role="status" className="text-sm">
      {i18n._('finance.worked-out')} <Money amount={refund.proposed} /> · {i18n._('finance.col-paid')}{' '}
      <Money amount={refund.paid} />
    </p>
  );
}

function LeftToPay({ refund }: { readonly refund: RefundView }): ReactNode {
  const { i18n } = useLingui();
  return (
    <p role="status" className="grid gap-1 text-sm">
      <span>
        {i18n._('finance.col-left')} <Money amount={refund.left} />
      </span>
      <RefundElsewhere refund={refund} />
    </p>
  );
}

function JobFigures({ kind, refund }: { readonly kind: RefundJob['kind']; readonly refund: RefundView }): ReactNode {
  if (kind === 'correct') return null;
  return kind === 'pay' ? <LeftToPay refund={refund} /> : <RefundFigures refund={refund} />;
}

interface RefundPagesProps extends Pick<TabProps, 'scope' | 'access'> {
  readonly state: RefundState;
  readonly onJob: (job: RefundJob) => void;
}

function RefundPages({ scope, access, state, onJob }: RefundPagesProps): ReactNode {
  const { i18n } = useLingui();
  const refunds = usePages<RefundsView>(scope, FINANCE_ROUTES.refunds, { state });
  return (
    <PagedList
      list={refunds}
      empty={<NothingHere titleId={EMPTY_IDS[state]} />}
      above={({ total }) =>
        total !== null &&
        state !== 'settled' && (
          <p className="text-sm font-semibold">
            {i18n._('finance.total')} <SignedMoney amount={total} words={REFUND_LEFT} />
          </p>
        )
      }
    >
      {(rows, members) => <RefundList rows={rows} members={members} access={access} onJob={onJob} />}
    </PagedList>
  );
}

export function RefundsTab({ scope, access, search, change }: TabProps): ReactNode {
  const { i18n } = useLingui();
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
      <TabBar
        label={i18n._('finance.refund-states')}
        tabs={REFUND_STATES.map((value) => ({ value, label: i18n._(STATE_IDS[value]) }))}
        shown={state}
        onShow={show}
      />
      <RefundPages scope={scope} access={access} state={state} onJob={setJob} />
      {job !== null && (
        <DueDialog
          scope={scope}
          due={job.refund}
          specOf={(refund) => specOf(job, refund)}
          nowOf={refundNowOf}
          onClose={close}
        >
          {(refund) => <JobFigures kind={job.kind} refund={refund} />}
        </DueDialog>
      )}
    </Section>
  );
}
