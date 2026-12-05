import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { PLATFORM_CURRENCY_CODE } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useLocalFormat } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { OrderRowView } from '../model/order-row-view';

/** The catalogue id of each delivery type; a type the list does not know prints as served. */
const DELIVERY_LABEL_IDS: Readonly<Record<string, string>> = {
  home: 'order-ops.delivery-home',
  stopdesk: 'order-ops.delivery-stopdesk',
};

/** The order's number over its date and time. */
export function OrderCell({ row }: { readonly row: OrderRowView }): ReactNode {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  return (
    <div className="grid gap-1">
      <span className="font-medium">
        {row.number === null ? (
          <span className="text-muted-foreground">{i18n._('order-ops.number-missing')}</span>
        ) : (
          <LtrRun>{row.number}</LtrRun>
        )}
      </span>
      <time dateTime={row.createdAt} className="text-muted-foreground text-xs">
        {formatDate(row.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}
      </time>
    </div>
  );
}

/** How many items the order holds. */
export function ItemsText({ row }: { readonly row: OrderRowView }): ReactNode {
  const { i18n } = useLingui();
  return i18n._('order-ops.items-count', { count: row.itemCount });
}

/** Home delivery or stop desk. */
export function DeliveryText({ row }: { readonly row: OrderRowView }): ReactNode {
  const { i18n } = useLingui();
  const labelId = DELIVERY_LABEL_IDS[row.delivery];
  return labelId === undefined ? row.delivery : i18n._(labelId);
}

/** Who has the order; an unassigned one reads muted rather than leaving the cell empty. */
export function AssigneeText({ row }: { readonly row: OrderRowView }): ReactNode {
  const { i18n } = useLingui();
  // shortcut: the row carries the assignee's id only, so it reads "Assigned"; show the name once the assignee option source (Task 10b) lands.
  return row.assigned ? (
    i18n._('order-ops.assigned')
  ) : (
    <span className="text-muted-foreground">{i18n._('order-ops.unassigned')}</span>
  );
}

/** The order's total in dinars. */
export function TotalText({ row }: { readonly row: OrderRowView }): ReactNode {
  const { formatCurrency } = useLocalFormat();
  return <LtrRun>{formatCurrency(row.total, PLATFORM_CURRENCY_CODE)}</LtrRun>;
}
