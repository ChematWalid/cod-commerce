import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import {
  type CarrierCashView,
  type CarrierChargesView,
  type CarrierChargeView,
  FINANCE_ROUTES,
  type MemberNamesView,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { CHARGE_TEST_ID } from '../constants';
import type { ChangeSearch } from '../hooks/use-finance-search';
import { useWords } from '../hooks/use-words';
import type { Access } from '../model/access';
import {
  billAnotherOf,
  CHARGE_KIND_IDS,
  type ChargeJob,
  forgiveOf,
  jobOf,
  undoPaymentOf,
} from '../model/charge-entries';
import type { EntrySpec } from '../model/entry';
import { membersOf, usePages } from '../queries';
import { ActionButton } from './action-button';
import { CARRIER_CHARGES, Day, Name, OrderLink, SignedMoney } from './atoms';
import { Loaded, NothingHere, Section, ShowMore } from './list-states';
import { Member } from './member';
import { RowList } from './row-list';

interface ChargeListProps {
  readonly scope: StoreScope | null;
  readonly carrier: CarrierCashView;
  readonly access: Access;
  readonly change: ChangeSearch;
  readonly onOpen: (spec: EntrySpec) => void;
}

interface ChargeProps extends ChargeListProps {
  readonly charge: CarrierChargeView;
  readonly rows: readonly CarrierChargeView[];
  readonly members: MemberNamesView;
}

function ChargeWords({ charge, members }: Pick<ChargeProps, 'charge' | 'members'>): ReactNode {
  const { i18n } = useLingui();
  const { money } = useWords();
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">{i18n._(CHARGE_KIND_IDS[charge.kind])}</span>
      {charge.kind === 'payout-owed-back' && (
        <span className="text-sm">{i18n._('finance.paid-for-undelivered', { amount: money(charge.amount) })}</span>
      )}
      {charge.note !== null && (
        <span className="text-muted-foreground text-sm">
          <Name>{charge.note}</Name>
        </span>
      )}
      {charge.codOrderId !== null && <OrderLink id={charge.codOrderId} number={null} />}
      <Member id={charge.actorId} members={members} />
    </div>
  );
}

const SPEC_JOBS = {
  bill: { labelId: 'finance.billed-another', specOf: billAnotherOf, needs: 'correctsCarriers' },
  forgive: { labelId: 'finance.not-asked-back', specOf: forgiveOf, needs: 'correctsCarriers' },
  undo: { labelId: 'finance.undo', specOf: undoPaymentOf, needs: 'undoesCollections' },
} as const satisfies Readonly<Record<Exclude<ChargeJob, 'lost-parcel'>, object>>;

function ChargeAction({ charge, rows, carrier, access, change, onOpen }: ChargeProps): ReactNode {
  const { i18n } = useLingui();
  const job = jobOf(charge, rows);
  if (job === undefined) return null;
  const of = i18n._(CHARGE_KIND_IDS[charge.kind]);
  if (job === 'lost-parcel') {
    const toLostParcels = (): void => {
      change({ tab: 'lost-parcels' });
    };
    return <ActionButton labelId="finance.see-lost-parcel" of={of} onPress={toLostParcels} />;
  }
  const { labelId, specOf, needs } = SPEC_JOBS[job];
  if (!access[needs]) return null;
  return (
    <ActionButton
      labelId={labelId}
      of={of}
      onPress={() => {
        onOpen(specOf(carrier.carrierAccountId, charge));
      }}
    />
  );
}

export function ChargeList(props: ChargeListProps): ReactNode {
  const { scope, carrier } = props;
  const path = FINANCE_ROUTES.charges.replace(':agentId', carrier.carrierAccountId);
  const charges = usePages<CarrierChargesView>(scope, path);
  return (
    <Section titleId="finance.charges" note={<Name>{carrier.name}</Name>}>
      <Loaded answer={charges}>
        {({ pages }) => {
          const rows = pages.flatMap((page) => page.rows);
          const members = membersOf(pages);
          if (rows.length === 0) return <NothingHere titleId="finance.charges-empty" />;
          return (
            <>
              <RowList
                labelId="finance.charges"
                testId={CHARGE_TEST_ID}
                rows={rows}
                columns={[
                  { labelId: 'finance.col-what', cell: (charge) => <ChargeWords charge={charge} members={members} /> },
                  { labelId: 'finance.col-date', cell: ({ occurredAt }) => <Day at={occurredAt} /> },
                  {
                    labelId: 'finance.amount',
                    cell: ({ amount }) => <SignedMoney amount={amount} words={CARRIER_CHARGES} />,
                  },
                  {
                    labelId: 'finance.col-actions',
                    cell: (charge) => <ChargeAction {...props} {...{ charge, rows, members }} />,
                  },
                ]}
              />
              <ShowMore pages={charges} />
            </>
          );
        }}
      </Loaded>
    </Section>
  );
}
