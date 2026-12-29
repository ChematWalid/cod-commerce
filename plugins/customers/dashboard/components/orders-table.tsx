import { LtrRun, ListPager } from '@cod/plugin-merchant-shell/shell-api';
import type { CustomerOrderView } from '@cod/shared';
import { CUSTOMERS_PAGE_DEFAULT, formatAmount, formatDzdAmount, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { dayOf, STATUS_LABEL_IDS } from '../model/view';

interface OrdersTableProps {
  readonly title: string;
  readonly orders: readonly CustomerOrderView[];
  readonly total: number;
  /** Set on the paged table; the in-progress list is one page. */
  readonly paging?: { readonly page: number; readonly onPage: (page: number) => void };
}

/** The order's total, with the cash really collected under it when the two differ. */
function TotalCell({ order, locale }: { readonly order: CustomerOrderView; readonly locale: string }): ReactNode {
  const { i18n } = useLingui();
  const { total, collected } = order;
  return (
    <TableCell>
      <bdi>{formatDzdAmount(total, locale)}</bdi>
      {collected !== undefined && (
        <span className="text-muted-foreground block text-xs">
          {i18n._('customers.order-collected', { amount: isolateName(formatDzdAmount(collected, locale)) })}
        </span>
      )}
    </TableCell>
  );
}

function OrderRow({ order, locale }: { readonly order: CustomerOrderView; readonly locale: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <TableRow>
      <TableHead scope="row" className="text-foreground font-normal">
        <LtrRun>{order.orderNumber ?? order.id}</LtrRun>
      </TableHead>
      <TableCell>{dayOf(order.createdAt, locale)}</TableCell>
      <TableCell className={ITEMS_HIDDEN_ON_PHONE}>
        <LtrRun>{formatAmount(order.itemCount, locale)}</LtrRun>
      </TableCell>
      <TotalCell order={order} locale={locale} />
      <TableCell>
        <span className="flex flex-wrap items-center gap-1">
          {i18n._(STATUS_LABEL_IDS[order.status])}
          {order.isPartlyAccepted && <Badge variant="outline">{i18n._('customers.order-partly-accepted')}</Badge>}
        </span>
      </TableCell>
    </TableRow>
  );
}

/** On a phone the item count goes first, so the status stays on screen without sideways scrolling. */
const ITEMS_HIDDEN_ON_PHONE = 'max-sm:hidden';
const ITEMS_COLUMN_ID = 'customers.column-items';

const COLUMN_IDS = [
  'customers.column-order',
  'customers.column-date',
  ITEMS_COLUMN_ID,
  'customers.column-total',
  'customers.column-status',
] as const;

/** The table scrolls inside its own box on phones, never the page. */
function OrderRows({ title, orders }: Pick<OrdersTableProps, 'title' | 'orders'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="relative overflow-x-auto rounded-lg border">
      <Table aria-label={title} className="max-sm:[&_td]:px-2 max-sm:[&_td]:whitespace-normal max-sm:[&_th]:px-2">
        <TableHeader>
          <TableRow>
            {COLUMN_IDS.map((id) => (
              <TableHead key={id} scope="col" className={id === ITEMS_COLUMN_ID ? ITEMS_HIDDEN_ON_PHONE : undefined}>
                {i18n._(id)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((order) => (
            <OrderRow key={order.id} order={order} locale={i18n.locale} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** A customer's orders: Order, Date, Items, Total, Status. */
export function OrdersTable({ title, orders, total, paging }: OrdersTableProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <section className="grid gap-2" aria-label={title}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {orders.length === 0 ? (
        <p className="text-muted-foreground text-sm">{i18n._('customers.orders-empty')}</p>
      ) : (
        <OrderRows title={title} orders={orders} />
      )}
      {paging !== undefined && (
        <ListPager
          page={paging.page}
          total={total}
          pageSize={CUSTOMERS_PAGE_DEFAULT}
          onPage={paging.onPage}
          previousId="customers.previous"
          nextId="customers.next"
        />
      )}
    </section>
  );
}
