import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type CompensationState, type CompensationsView, FINANCE_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { correctCompensationOf, expectOf, giveBackOf, keepOf, receiveOf } from '../model/due-entries';
import { compensationNowOf } from '../model/errors';
import { membersOf, usePages, useCarrierCash } from '../queries';
import { Money } from './atoms';
import { type CompensationJob, CompensationList, type CompensationListProps } from './compensation-list';
import { EntryDialog } from './entry-dialog';
import type { TabProps } from './finance-screen';
import { Loaded, NothingHere, Section, ShowMore } from './list-states';
import { StateTabs } from './state-tabs';

const LISTED_STATES = ['owed', 'settled'] as const satisfies readonly CompensationState[];
type ListedState = (typeof LISTED_STATES)[number];
const STATE_IDS: Readonly<Record<ListedState, string>> = {
  owed: 'finance.lost-owed',
  settled: 'finance.lost-settled',
};
const EMPTY_IDS: Readonly<Record<ListedState, string>> = {
  owed: 'finance.no-lost-owed',
  settled: 'finance.no-lost-settled',
};
const SPEC_OF = { expect: expectOf, receive: receiveOf, 'give-back': giveBackOf, keep: keepOf } as const;

const specOf = (job: CompensationJob) =>
  job.kind === 'correct' ? correctCompensationOf(job.compensation, job.entry) : SPEC_OF[job.kind](job.compensation);

interface CompensationDialogProps {
  readonly scope: StoreScope | null;
  readonly job: CompensationJob;
  readonly onClose: () => void;
}

function CompensationDialog({ scope, job, onClose }: CompensationDialogProps): ReactNode {
  const { i18n } = useLingui();
  const [compensation, setCompensation] = useState(job.compensation);
  const { amount, received, goodsCost } = compensation;
  return (
    <EntryDialog
      scope={scope}
      spec={specOf({ ...job, compensation })}
      onClose={onClose}
      onRefused={(error) => {
        setCompensation({ ...compensation, ...compensationNowOf(error) });
      }}
    >
      {job.kind === 'expect' && (
        <ul role="status" className="grid gap-1 text-sm">
          {amount !== null && (
            <li>
              {i18n._('finance.expected-now')} <Money amount={amount} />
            </li>
          )}
          {received > 0 && (
            <li>
              {i18n._('finance.entry-received')} <Money amount={received} />
            </li>
          )}
          {typeof goodsCost === 'number' && (
            <li>
              {i18n._('finance.goods-cost')} <Money amount={goodsCost} />
            </li>
          )}
        </ul>
      )}
    </EntryDialog>
  );
}

interface CompensationPagesProps extends Omit<CompensationListProps, 'rows' | 'members'> {
  readonly scope: StoreScope | null;
  readonly state: ListedState;
}

function CompensationPages({ scope, state, ...list }: CompensationPagesProps): ReactNode {
  const { i18n } = useLingui();
  const compensations = usePages<CompensationsView>(scope, FINANCE_ROUTES.compensations, { state });
  return (
    <Loaded answer={compensations}>
      {({ pages }) => {
        const rows = pages.flatMap((page) => page.rows);
        if (rows.length === 0) return <NothingHere titleId={EMPTY_IDS[state]} />;
        return (
          <>
            {state === 'owed' && (
              <p className="text-sm font-semibold">
                {i18n._('finance.still-to-receive')} <Money amount={pages[0]?.total ?? '0'} />
              </p>
            )}
            <CompensationList {...list} rows={rows} members={membersOf(pages)} />
            <ShowMore pages={compensations} />
          </>
        );
      }}
    </Loaded>
  );
}

function ToAnswer({ scope, ...list }: Omit<CompensationPagesProps, 'state'>): ReactNode {
  const answers = usePages<CompensationsView>(scope, FINANCE_ROUTES.compensations, { state: 'to-answer' });
  if (answers.data?.pages[0]?.rows.length === 0) return null;
  return (
    <Section titleId="finance.found-parcels">
      <Loaded answer={answers}>
        {({ pages }) => (
          <>
            <CompensationList {...list} rows={pages.flatMap((page) => page.rows)} members={membersOf(pages)} />
            <ShowMore pages={answers} />
          </>
        )}
      </Loaded>
    </Section>
  );
}

export function LostParcelsTab({ scope, access, search, change }: TabProps): ReactNode {
  const [job, setJob] = useState<CompensationJob | null>(null);
  const carriers = useCarrierCash(scope).data?.carriers ?? [];
  const nameOf = (id: string) => carriers.find(({ carrierAccountId }) => carrierAccountId === id)?.name;
  const state = search.lost === 'settled' ? 'settled' : 'owed';
  const list = { scope, access, nameOf, onJob: setJob };
  const show = (lost: ListedState | undefined): void => {
    change({ lost });
  };
  const close = (): void => {
    setJob(null);
  };
  return (
    <>
      <ToAnswer {...list} />
      <Section titleId="finance.tab-lost-parcels">
        <StateTabs
          labelId="finance.lost-states"
          states={LISTED_STATES}
          labelIds={STATE_IDS}
          shown={state}
          onShow={show}
        />
        <CompensationPages {...list} state={state} />
      </Section>
      {job !== null && <CompensationDialog scope={scope} job={job} onClose={close} />}
    </>
  );
}
