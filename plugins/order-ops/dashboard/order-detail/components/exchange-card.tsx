import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { COD_ORDER_ROUTES, TO_GIVE_BACK_LINK } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { buttonVariants, cn } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import {
  EXCHANGE_CARD_TEST_ID,
  EXCHANGE_CONFLICT_TEST_ID,
  RETURNS_PAGE_PATH,
  SEE_REFUNDS_PERMISSION_KEY,
  SEE_RETURNS_PERMISSION_KEY,
} from '../constants';
import type { OrderDetailDto } from '../dto';
import { useExchangeReturn } from '../exchange-queries';

const LINK = cn(buttonVariants({ variant: 'outline' }), 'h-auto min-h-11 whitespace-normal text-center');

function OrderLink({ orderId, labelId }: { readonly orderId: string; readonly labelId: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Link to={COD_ORDER_ROUTES.detail} params={{ orderId }} className={LINK}>
      {i18n._(labelId)}
    </Link>
  );
}

/** The exchange was delivered but its return could not reopen: staff check the goods and the cash by hand. */
function Conflict({ otherOrderId }: { readonly otherOrderId: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div
      role="alert"
      data-testid={EXCHANGE_CONFLICT_TEST_ID}
      className="border-warning bg-warning/10 grid justify-items-start gap-2 rounded-md border-s-4 p-3 text-sm"
    >
      <p className="text-pretty">{i18n._('order-ops.exchange-conflict')}</p>
      <OrderLink orderId={otherOrderId} labelId="order-ops.exchange-view-other" />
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

function RefundsLink({ order, scope }: ExchangeCardProps): ReactNode {
  const { i18n } = useLingui();
  const held = useHeldPermissions(scope);
  if (order.exchange?.money?.state !== 'due' || !held.has(SEE_REFUNDS_PERMISSION_KEY)) return null;
  return (
    <Link {...TO_GIVE_BACK_LINK} className={LINK}>
      {i18n._('order-ops.exchange-see-refunds')}
    </Link>
  );
}

interface ExchangeCardProps {
  readonly order: OrderDetailDto;
  readonly scope: StoreScope | null;
}

/** The link between an exchange and the order it exchanges, shown on both. The money is in the totals card. */
export function ExchangeCard({ order, scope }: ExchangeCardProps): ReactNode {
  const { i18n } = useLingui();
  const { exchange } = order;
  if (!exchange) return null;
  const { ofOrderId, siblingOrderId, conflictWith } = exchange;
  return (
    <div data-testid={EXCHANGE_CARD_TEST_ID} className="grid justify-items-start gap-3">
      {conflictWith !== null && <Conflict otherOrderId={conflictWith} />}
      {ofOrderId !== null && (
        <>
          <p className="text-sm text-pretty">{i18n._('order-ops.exchange-is-exchange')}</p>
          <OrderLink orderId={ofOrderId} labelId="order-ops.exchange-view-original" />
        </>
      )}
      {siblingOrderId !== null && (
        <>
          <p className="text-sm text-pretty">{i18n._('order-ops.exchange-was-exchanged')}</p>
          <OrderLink orderId={siblingOrderId} labelId="order-ops.exchange-view-exchange" />
        </>
      )}
      <ProcessLink order={order} scope={scope} />
      <RefundsLink order={order} scope={scope} />
    </div>
  );
}
