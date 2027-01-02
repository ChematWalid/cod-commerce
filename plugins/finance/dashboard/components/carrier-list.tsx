import { NameText, CountText } from '@cod/plugin-merchant-shell/shell-api';
import type { CarrierCashView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { CARRIER_TEST_ID } from '../constants';
import type { Access } from '../model/access';
import { signOf } from '../model/amount';
import { CARRIER_BALANCE, CARRIER_CHARGES, Day, Money, SignedMoney } from './atoms';
import { RowActions } from './row-actions';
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
        <NameText>{row.name}</NameText>
      </span>
      {row.isDeleted && <span className="text-muted-foreground text-xs">{i18n._('finance.carrier-deleted')}</span>}
      {row.disputed.orderCount > 0 && (
        <span className="cod-text-warning text-xs">
          {i18n._('finance.disputed')} <Money amount={row.disputed.amount} /> · {i18n._('finance.orders')}{' '}
          <CountText count={row.disputed.orderCount} />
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
        {i18n._('finance.orders')} <CountText count={row.orderCount} />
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
        <Day at={row.lastCollection.occurredAt} />
      </span>
      {signOf(row.paidToday) !== 'none' && (
        <span className="text-xs">
          {i18n._('finance.paid-today')} <Money amount={row.paidToday} />
        </span>
      )}
    </div>
  );
}

type ActionsProps = Omit<CarrierListProps, 'carriers'> & { readonly row: Row };

function Actions({ row, access, shown, onShow, onJob }: ActionsProps): ReactNode {
  const isShown = shown === row.id;
  const canPay = access.paysCharges && signOf(row.openCharges) === 'plus';
  const ask = (job: CarrierJob) => () => {
    onJob(job, row);
  };
  const show = (): void => {
    onShow(isShown ? undefined : row.id);
  };
  return (
    <RowActions
      of={row.name}
      actions={[
        { isOpen: access.recordsCollections, labelId: 'finance.record-collection', onPress: ask('collect') },
        { isOpen: canPay, labelId: 'finance.pay-in-cash', onPress: ask('pay') },
        { isOpen: access.correctsCarriers, labelId: 'finance.opening-balance', onPress: ask('open') },
        { isOpen: true, labelId: isShown ? 'finance.hide-charges' : 'finance.see-charges', onPress: show },
      ]}
    />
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
