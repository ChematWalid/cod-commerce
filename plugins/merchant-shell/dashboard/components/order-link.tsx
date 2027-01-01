import { COD_ORDER_ROUTES, isolateLtr } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

interface OrderLinkProps {
  readonly order: { readonly id: string; readonly orderNumber: string | null } | null;
}

export function OrderLink({ order }: OrderLinkProps): ReactNode {
  const { i18n } = useLingui();
  if (order === null) return null;
  return (
    <Link
      to={COD_ORDER_ROUTES.detail}
      params={{ orderId: order.id }}
      className="-my-2 inline-flex min-h-11 items-center underline underline-offset-2"
    >
      {order.orderNumber === null
        ? i18n._('shell.order-link-unnumbered')
        : i18n._('shell.order-link', { number: isolateLtr(order.orderNumber) })}
    </Link>
  );
}
