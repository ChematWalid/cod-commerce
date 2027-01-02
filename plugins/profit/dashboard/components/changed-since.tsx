import {
  Day,
  NameText,
  OrderTextLink,
  Quiet,
  RowList,
  type StoreScope,
  TapButton,
  useFormats,
} from '@cod/plugin-merchant-shell/shell-api';
import { isolateLtr, type Pnl } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { PROFIT_CHANGE_TEST_ID } from '../constants';
import type { ReportAccess } from '../model/access';
import { CHANGE_IDS, type ListedChange, listedChangesOf, placeOfChange } from '../model/changes';
import type { ReportParams } from '../model/report-search';
import { useProfitChanges } from '../queries';
import { PagedList } from './list-states';

interface ChangesProps {
  readonly scope: StoreScope | null;
  readonly access: ReportAccess;
  readonly params: ReportParams;
}

interface OfChange {
  readonly change: ListedChange;
  readonly access: ReportAccess;
}

function OrderOfChange({ change: { codOrderId, orderNumber }, access }: OfChange): ReactNode {
  const { i18n } = useLingui();
  if (codOrderId === null) return null;
  const text =
    orderNumber === null ? i18n._('profit.an-order') : i18n._('profit.order', { number: isolateLtr(orderNumber) });
  return access.opensOrders ? <OrderTextLink orderId={codOrderId}>{text}</OrderTextLink> : <span>{text}</span>;
}

function PlaceOfChange({ change, access }: OfChange): ReactNode {
  const { i18n } = useLingui();
  const place = placeOfChange(change, access);
  if (place === undefined) return null;
  return (
    <Link {...place} className="-my-2 inline-flex min-h-11 items-center underline underline-offset-2">
      {change.expenseName === undefined ? i18n._('profit.see-it') : <NameText>{change.expenseName}</NameText>}
    </Link>
  );
}

function WhatItWas(props: OfChange): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-start gap-1">
      <span>{i18n._(CHANGE_IDS[props.change.kind])}</span>
      <OrderOfChange {...props} />
      <PlaceOfChange {...props} />
    </div>
  );
}

function Changes({ scope, access, params }: ChangesProps): ReactNode {
  const changes = useProfitChanges(scope, params);
  return (
    <PagedList list={changes} empty={<Quiet id="profit.no-changes" />}>
      {(rows) => (
        <RowList
          labelId="profit.changes"
          testId={PROFIT_CHANGE_TEST_ID}
          rows={listedChangesOf(rows)}
          columns={[
            { labelId: 'profit.col-change', cell: (change) => <WhatItWas change={change} access={access} /> },
            { labelId: 'profit.col-day-changed', cell: ({ day }) => <Day at={day} /> },
            { labelId: 'profit.col-recorded', cell: ({ recordedAt }) => <Day at={recordedAt} /> },
          ]}
        />
      )}
    </PagedList>
  );
}

export function ChangedSince({ report, ...props }: ChangesProps & { readonly report: Pnl }): ReactNode {
  const { i18n } = useLingui();
  const { day } = useFormats();
  const [isOpen, setIsOpen] = useState(false);
  const { changedSince, days } = report;
  if (changedSince === null || changedSince === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-3">
      <div>
        <TapButton
          variant="outline"
          className="h-auto whitespace-normal text-start"
          aria-expanded={isOpen}
          onClick={() => {
            setIsOpen(!isOpen);
          }}
        >
          {i18n._('profit.changed-since', { day: day(days.to), count: changedSince })}
        </TapButton>
      </div>
      {isOpen && <Changes {...props} />}
    </div>
  );
}
