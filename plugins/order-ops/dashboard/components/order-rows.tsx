import { useLingui } from '@lingui/react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ORDER_ROW_TEST_ID, ORDERS_TABLE_TEST_ID } from '../constants';
import type { OrderRowView } from '../model/order-row-view';
import { CustomerCell } from './customer-cell';
import { AssigneeText, DeliveryText, ItemsText, OrderCell, TotalText } from './order-cells';
import { StatusPill } from './status-pill';

/**
 * What later tasks add to the rows. Nothing renders for a slot that is not given, so the columns appear when their
 * task lands: selection (Task 12) and the row actions (Task 11).
 */
export interface RowSlots {
  readonly select?: { readonly header: ReactNode; readonly cell: (row: OrderRowView) => ReactNode };
  readonly actions?: (row: OrderRowView) => ReactNode;
}

export interface OrderRowsProps extends RowSlots {
  readonly rows: readonly OrderRowView[];
}

/** `align-top`: every cell starts at the row's top, since the customer cell is the tallest. */
const CELL = 'whitespace-normal align-top';

function HeaderRow({ select, actions }: RowSlots): ReactNode {
  const { i18n } = useLingui();
  return (
    <TableRow>
      {select !== undefined && <TableHead>{select.header}</TableHead>}
      <TableHead className="text-start">{i18n._('order-ops.col-order')}</TableHead>
      <TableHead className="text-start">{i18n._('order-ops.col-customer')}</TableHead>
      <TableHead className="text-start">{i18n._('order-ops.col-items')}</TableHead>
      <TableHead className="text-start">{i18n._('order-ops.col-delivery')}</TableHead>
      <TableHead className="text-start">{i18n._('order-ops.col-status')}</TableHead>
      <TableHead className="text-start">{i18n._('order-ops.col-assignee')}</TableHead>
      <TableHead className="text-end">{i18n._('order-ops.col-total')}</TableHead>
      {actions !== undefined && (
        <TableHead className="text-end">
          <span className="sr-only">{i18n._('order-ops.column-actions')}</span>
        </TableHead>
      )}
    </TableRow>
  );
}

function OrderRow({ row, select, actions }: RowSlots & { readonly row: OrderRowView }): ReactNode {
  return (
    <TableRow data-testid={ORDER_ROW_TEST_ID} data-order-id={row.orderId}>
      {select !== undefined && <TableCell className={CELL}>{select.cell(row)}</TableCell>}
      <TableCell className={CELL}>
        <OrderCell row={row} />
      </TableCell>
      <TableCell className={CELL}>
        <CustomerCell row={row} />
      </TableCell>
      <TableCell className={CELL}>
        <ItemsText row={row} />
      </TableCell>
      <TableCell className={CELL}>
        <DeliveryText row={row} />
      </TableCell>
      <TableCell className={CELL}>
        <StatusPill row={row} />
      </TableCell>
      <TableCell className={CELL}>
        <AssigneeText row={row} />
      </TableCell>
      <TableCell className={`${CELL} text-end tabular-nums`}>
        <TotalText row={row} />
      </TableCell>
      {actions !== undefined && <TableCell className={`${CELL} text-end`}>{actions(row)}</TableCell>}
    </TableRow>
  );
}

/** The orders as a table, one row per order. Shown only where the page is wide enough; narrower, the cards show. */
export function OrderRows({ rows, ...slots }: OrderRowsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="hidden @4xl:block">
      <Table data-testid={ORDERS_TABLE_TEST_ID} aria-label={i18n._('order-ops.orders-title')}>
        <TableHeader>
          <HeaderRow {...slots} />
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <OrderRow key={row.id} row={row} {...slots} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
