import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { buttonVariants, cn } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import {
  EXCHANGE_CARD_TEST_ID,
  EXCHANGE_CONFLICT_TEST_ID,
  RETURNS_PAGE_PATH,
  SEE_RETURNS_PERMISSION_KEY,
} from '../constants';
import type { OrderDetailDto } from '../dto';
import { useExchangeReturn } from '../exchange-queries';
import { LinkedOrder } from './linked-order';

/** The exchange was delivered but its return could not reopen: staff check the goods and the cash by hand. */
function Conflict({ otherOrderId }: { readonly otherOrderId: string }): ReactNode {
  return (
    <div
      role="alert"
      data-testid={EXCHANGE_CONFLICT_TEST_ID}
      className="border-warning bg-warning/10 grid justify-items-start gap-2 rounded-md border-s-4 p-3 text-sm"
    >
      <LinkedOrder orderId={otherOrderId} textId="order-ops.exchange-conflict" linkId="order-ops.exchange-view-other" />
    </div>
  );
}

/** "Process the return", once the exchange is delivered and the server lists a return that waits. */
function ProcessLink({ order, scope }: ExchangeCardProps): ReactNode {
  const { i18n } = useLingui();
  const held = useHeldPermissions(scope);
  const ofOrderId = order.exchange?.ofOrderId;
  const mayLook = held.has(SEE_RETURNS_PERMISSION_KEY) && order.exchange?.money?.state === 'due';
  const exchange =
    mayLook && ofOrderId && order.orderNumber !== null
      ? { orderNumber: order.orderNumber, originalId: ofOrderId }
      : null;
  const returnId = useExchangeReturn(scope, exchange).data;
  if (!returnId) return null;
  return (
    <Link to={RETURNS_PAGE_PATH} search={{ returnId }} className={cn(buttonVariants(), 'min-h-11')}>
      {i18n._('order-ops.exchange-process-return')}
    </Link>
  );
}

interface ExchangeCardProps {
  readonly order: OrderDetailDto;
  readonly scope: StoreScope | null;
}

/** The link between an exchange and the order it exchanges, shown on both. The money is in the totals card. */
export function ExchangeCard({ order, scope }: ExchangeCardProps): ReactNode {
  const { exchange } = order;
  if (!exchange) return null;
  const { ofOrderId, siblingOrderId, conflictWith } = exchange;
  return (
    <div data-testid={EXCHANGE_CARD_TEST_ID} className="grid justify-items-start gap-3">
      {conflictWith !== null && <Conflict otherOrderId={conflictWith} />}
      {ofOrderId !== null && (
        <LinkedOrder
          orderId={ofOrderId}
          textId="order-ops.exchange-is-exchange"
          linkId="order-ops.exchange-view-original"
        />
      )}
      {siblingOrderId !== null && (
        <LinkedOrder
          orderId={siblingOrderId}
          textId="order-ops.exchange-was-exchanged"
          linkId="order-ops.exchange-view-exchange"
        />
      )}
      <ProcessLink order={order} scope={scope} />
    </div>
  );
}
