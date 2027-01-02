import { isolateLtr } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { OrderTextLink } from './inline-texts';

interface OrderLinkProps {
  readonly order: { readonly id: string; readonly orderNumber: string | null } | null;
}

export function OrderLink({ order }: OrderLinkProps): ReactNode {
  const { i18n } = useLingui();
  if (order === null) return null;
  return (
    <OrderTextLink orderId={order.id}>
      {order.orderNumber === null
        ? i18n._('shell.order-link-unnumbered')
        : i18n._('shell.order-link', { number: isolateLtr(order.orderNumber) })}
    </OrderTextLink>
  );
}
