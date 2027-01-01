import { type StoreScope, TabBar, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { type CompensationState, type CompensationsView, type CompensationView, FINANCE_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { keepFocusOnPage } from '../focus';
import { correctCompensationOf, expectOf, giveBackOf, keepOf, receiveOf } from '../model/due-entries';
import { compensationNowOf } from '../model/errors';
import { usePages, useCarrierCash } from '../queries';
import { Money } from './atoms';
import { type CompensationJob, CompensationList, type CompensationListProps } from './compensation-list';
import { DueDialog } from './due-dialog';
import { NothingHere, Section } from './list-states';
import { PagedList } from './paged-list';
import type { TabProps } from './tab-props';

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

const specOf = (job: CompensationJob, compensation: CompensationView) =>
  job.kind === 'correct' ? correctCompensationOf(compensation, job.entry) : SPEC_OF[job.kind](compensation);

function CompensationFigures({ compensation }: { readonly compensation: CompensationView }): ReactNode {
  const { i18n } = useLingui();
  const { amount, received, goodsCost } = compensation;
  return (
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
    <PagedList
      list={compensations}
      empty={<NothingHere titleId={EMPTY_IDS[state]} />}
      above={({ total }) =>
        state === 'owed' && (
          <p className="text-sm font-semibold">
            {i18n._('finance.still-to-receive')} <Money amount={total} />
          </p>
        )
      }
    >
      {(rows, members) => <CompensationList {...list} rows={rows} members={members} />}
    </PagedList>
  );
}

function ToAnswer({ scope, ...list }: Omit<CompensationPagesProps, 'state'>): ReactNode {
  const answers = usePages<CompensationsView>(scope, FINANCE_ROUTES.compensations, { state: 'to-answer' });
  if (answers.data?.pages[0]?.rows.length === 0) return null;
  return (
    <Section titleId="finance.found-parcels">
      <PagedList list={answers} empty={null}>
        {(rows, members) => <CompensationList {...list} rows={rows} members={members} />}
      </PagedList>
    </Section>
  );
}

interface OneParcelProps extends Omit<CompensationPagesProps, 'state'> {
  readonly parcelId: string;
  readonly onClear: () => void;
}

function OneParcel({ scope, parcelId, onClear, ...list }: OneParcelProps): ReactNode {
  const { i18n } = useLingui();
  const found = usePages<CompensationsView>(scope, FINANCE_ROUTES.compensations, { parcelId });
  const everyParcel = (
    <TapButton
      variant="outline"
      onClick={() => {
        onClear();
        keepFocusOnPage();
      }}
    >
      {i18n._('finance.every-lost-parcel')}
    </TapButton>
  );
  return (
    <Section titleId="finance.one-lost-parcel" actions={everyParcel}>
      <PagedList list={found} empty={<NothingHere titleId="finance.no-such-lost-parcel" />}>
        {(rows, members) => <CompensationList {...list} rows={rows} members={members} />}
      </PagedList>
    </Section>
  );
}

type ListsProps = Omit<CompensationPagesProps, 'state'> & Pick<TabProps, 'search' | 'change'>;

function CompensationLists({ search, change, ...list }: ListsProps): ReactNode {
  const { i18n } = useLingui();
  const state = search.lost === 'settled' ? 'settled' : 'owed';
  const show = (lost: ListedState | undefined): void => {
    change({ lost });
  };
  return (
    <>
      <ToAnswer {...list} />
      <Section titleId="finance.tab-lost-parcels">
        <TabBar
          label={i18n._('finance.lost-states')}
          tabs={LISTED_STATES.map((value) => ({ value, label: i18n._(STATE_IDS[value]) }))}
          shown={state}
          onShow={show}
        />
        <CompensationPages {...list} state={state} />
      </Section>
    </>
  );
}

export function LostParcelsTab({ scope, access, search, change }: TabProps): ReactNode {
  const [job, setJob] = useState<CompensationJob | null>(null);
  const carriers = useCarrierCash(scope).data?.carriers ?? [];
  const nameOf = (id: string) => carriers.find(({ carrierAccountId }) => carrierAccountId === id)?.name;
  const list = { scope, access, nameOf, onJob: setJob };
  const clear = (): void => {
    change({ parcel: undefined });
  };
  const close = (): void => {
    setJob(null);
  };
  return (
    <>
      {search.parcel === undefined ? (
        <CompensationLists {...list} search={search} change={change} />
      ) : (
        <OneParcel {...list} parcelId={search.parcel} onClear={clear} />
      )}
      {job !== null && (
        <DueDialog
          scope={scope}
          due={job.compensation}
          specOf={(compensation) => specOf(job, compensation)}
          nowOf={compensationNowOf}
          onClose={close}
        >
          {(compensation) => job.kind === 'expect' && <CompensationFigures compensation={compensation} />}
        </DueDialog>
      )}
    </>
  );
}
