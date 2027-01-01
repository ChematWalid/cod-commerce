import { OrderTextLink } from '@cod/plugin-merchant-shell/shell-api';
import { isolateLtr, type StockEntryView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

interface OrderLinkProps {
  readonly order: Pick<NonNullable<StockEntryView['order']>, 'id' | 'orderNumber'> | null;
}

export function OrderLink({ order }: OrderLinkProps): ReactNode {
  const { i18n } = useLingui();
  if (order === null) return null;
  return (
    <OrderTextLink orderId={order.id}>
      {order.orderNumber === null
        ? i18n._('inventory.open-order')
        : i18n._('inventory.order', { number: isolateLtr(order.orderNumber) })}
    </OrderTextLink>
  );
}
