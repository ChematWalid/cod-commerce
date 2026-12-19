import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { ORDER_ROW_TEST_ID, ORDERS_CARDS_TEST_ID } from '../constants';
import type { OrderRowView } from '../model/order-row-view';
import { CustomerCell } from './customer-cell';
import { AssigneeText, DeliveryText, ItemsText, OrderCell, TotalText } from './order-cells';
import type { OrderRowsProps, RowSlots } from './order-rows';
import { StatusPill } from './status-pill';

/** A fact of the card, its name above its value. */
function Fact({ labelId, children }: { readonly labelId: string; readonly children: ReactNode }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-1">
      <dt className="text-muted-foreground text-xs">{i18n._(labelId)}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function OrderCard({ row, select, actions }: RowSlots & { readonly row: OrderRowView }): ReactNode {
  return (
    <li
      data-testid={ORDER_ROW_TEST_ID}
      data-order-id={row.orderId}
      className="bg-card grid gap-3 rounded-lg border p-3"
    >
      <div className="flex items-start justify-between gap-2">
        {select?.cell(row)}
        <OrderCell row={row} />
        <StatusPill row={row} />
      </div>
      <CustomerCell row={row} />
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <Fact labelId="order-ops.col-items">
          <ItemsText row={row} />
        </Fact>
        <Fact labelId="order-ops.col-delivery">
          <DeliveryText row={row} />
        </Fact>
        <Fact labelId="order-ops.col-assignee">
          <AssigneeText row={row} />
        </Fact>
        <Fact labelId="order-ops.col-total">
          <TotalText row={row} />
        </Fact>
      </dl>
      {/* Call and Confirm (Task 11) take this full-width area. */}
      {actions !== undefined && <div className="flex flex-wrap gap-2">{actions(row)}</div>}
    </li>
  );
}

/**
 * The orders as cards, one per order: below the table's width the rows are read one at a time, and a table would
 * scroll sideways. Every fact of the table is here, named.
 */
export function OrderCards({ rows, ...slots }: OrderRowsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul
      data-testid={ORDERS_CARDS_TEST_ID}
      aria-label={i18n._('order-ops.orders-title')}
      className="grid gap-3 @4xl:hidden"
    >
      {rows.map((row) => (
        <OrderCard key={row.id} row={row} {...slots} />
      ))}
    </ul>
  );
}
