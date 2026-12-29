import type { CarrierCashView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { CARRIER_TEST_ID } from '../constants';
import type { Access } from '../model/access';
import { signOf } from '../model/amount';
import { ActionButton } from './action-button';
import { CARRIER_BALANCE, CARRIER_CHARGES, Count, Day, Money, Name, SignedMoney } from './atoms';
import { type Column, RowList } from './row-list';

export type CarrierJob = 'collect' | 'pay' | 'open';
type Row = CarrierCashView & { readonly id: string };

interface CarrierListProps {
  readonly carriers: readonly CarrierCashView[];
  readonly access: Access;
  readonly shown: string | undefined;
  readonly onShow: (carrierId: string | undefined) => void;
  readonly onJob: (job: CarrierJob, carrier: CarrierCashView) => void;
}

function Carrier({ row }: { readonly row: Row }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <Name>{row.name}</Name>
      </span>
      {row.isDeleted && <span className="text-muted-foreground text-xs">{i18n._('finance.carrier-deleted')}</span>}
      {row.disputed.orderCount > 0 && (
        <span className="cod-text-warning text-xs">
          {i18n._('finance.disputed')} <Money amount={row.disputed.amount} /> · {i18n._('finance.orders')}{' '}
          <Count value={row.disputed.orderCount} />
        </span>
      )}
    </div>
  );
}

function Held({ row }: { readonly row: Row }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-1">
      <Money amount={row.held} />
      <span className="text-muted-foreground text-xs">
        {i18n._('finance.orders')} <Count value={row.orderCount} />
        {row.oldestAt !== null && (
          <>
            {' · '}
            {i18n._('finance.since')} <Day at={row.oldestAt} />
          </>
        )}
      </span>
    </div>
  );
}

function LastCollection({ row }: { readonly row: Row }): ReactNode {
  const { i18n } = useLingui();
  if (row.lastCollection === null) return i18n._('finance.none-yet');
  return (
    <div className="grid gap-1">
      <Money amount={row.lastCollection.receivedAmount} />
      <span className="text-muted-foreground text-xs">
        <Day at={row.lastCollection.createdAt} />
      </span>
      {signOf(row.paidToday) !== 'none' && (
        <span className="text-xs">
          {i18n._('finance.paid-today')} <Money amount={row.paidToday} />
        </span>
      )}
    </div>
  );
}

function Actions({ row, access, shown, onShow, onJob }: Omit<CarrierListProps, 'carriers'> & { readonly row: Row }) {
  const jobs = [
    [access.recordsCollections, 'collect', 'finance.record-collection'],
    [access.paysCharges && signOf(row.openCharges) === 'plus', 'pay', 'finance.pay-in-cash'],
    [access.correctsCarriers, 'open', 'finance.opening-balance'],
  ] as const;
  const isShown = shown === row.id;
  return (
    <div className="flex flex-wrap gap-2">
      {jobs.map(
        ([isOpen, job, labelId]) =>
          isOpen && (
            <ActionButton
              key={job}
              labelId={labelId}
              of={row.name}
              onPress={() => {
                onJob(job, row);
              }}
            />
          ),
      )}
      <ActionButton
        labelId={isShown ? 'finance.hide-charges' : 'finance.see-charges'}
        of={row.name}
        onPress={() => {
          onShow(isShown ? undefined : row.id);
        }}
      />
    </div>
  );
}

const columnsOf = (props: Omit<CarrierListProps, 'carriers'>): readonly [Column<Row>, ...Column<Row>[]] => [
  { labelId: 'finance.col-carrier', cell: (row) => <Carrier row={row} /> },
  { labelId: 'finance.col-balance', cell: ({ balance }) => <SignedMoney amount={balance} words={CARRIER_BALANCE} /> },
  { labelId: 'finance.col-held', cell: (row) => <Held row={row} /> },
  {
    labelId: 'finance.col-charges',
    cell: ({ openCharges }) => <SignedMoney amount={openCharges} words={CARRIER_CHARGES} />,
  },
  { labelId: 'finance.col-last-collection', cell: (row) => <LastCollection row={row} /> },
  { labelId: 'finance.col-actions', cell: (row) => <Actions {...props} row={row} /> },
];

export function CarrierList({ carriers, ...props }: CarrierListProps): ReactNode {
  return (
    <RowList
      labelId="finance.tab-carrier-cash"
      testId={CARRIER_TEST_ID}
      rows={carriers.map((carrier) => ({ ...carrier, id: carrier.carrierAccountId }))}
      columns={columnsOf(props)}
    />
  );
}
