import { isolateLtr, type StockEntryView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

interface OrderLinkProps {
  readonly order: Pick<NonNullable<StockEntryView['order']>, 'id' | 'orderNumber'> | null;
}

export function OrderLink({ order }: OrderLinkProps): ReactNode {
  const { i18n } = useLingui();
  if (order === null) return null;
  return (
    <Link
      to={`/cod-orders/${order.id}`}
      className="-my-2 inline-flex min-h-11 items-center underline underline-offset-2"
    >
      {order.orderNumber === null
        ? i18n._('inventory.open-order')
        : i18n._('inventory.order', { number: isolateLtr(order.orderNumber) })}
    </Link>
  );
}
