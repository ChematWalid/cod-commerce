import { COD_ORDER_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { Button, buttonVariants, cn } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { statusColorOf } from '../../model/colors';
import { ORDER_CONFIRM_TEST_ID } from '../constants';
import type { OrderDetailDto } from '../dto';
import { formatDateTime } from '../model/format';
import { DELIVERY_PILLS, PAYMENT_PILLS, pillOf, SPAM_PILL, STATUS_PILLS } from '../model/pills';
import { ActionMenu } from './action-menu';
import { ModelPill, Pill } from './atoms';

interface OrderHeaderProps {
  readonly order: OrderDetailDto;
  /** False until requests go to the order's store: nothing is sent before then. */
  readonly ready: boolean;
  readonly busy: boolean;
  readonly confirmPending: boolean;
  readonly onConfirm: () => void;
  readonly onSelect: (action: string) => void;
}

/** The order's status, parcel and payment pills, and its own custom status when it has one. */
function Pills({ order }: { readonly order: OrderDetailDto }): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul className="flex flex-wrap items-center gap-2" aria-label={i18n._('order-ops.detail-pills')}>
      <li>
        <ModelPill pill={pillOf(STATUS_PILLS, order.status)} />
      </li>
      {order.customStatus !== null && (
        <li>
          <Pill tone={statusColorOf(order.customStatus.color)}>
            <bdi>{order.customStatus.name}</bdi>
          </Pill>
        </li>
      )}
      <li>
        <ModelPill pill={pillOf(DELIVERY_PILLS, order.pills.delivery)} />
      </li>
      <li>
        <ModelPill pill={pillOf(PAYMENT_PILLS, order.pills.payment)} />
      </li>
      {order.isSpam && (
        <li>
          <ModelPill pill={SPAM_PILL} />
        </li>
      )}
    </ul>
  );
}

/** Dispatch needs delivery companies (P5): shown disabled, with the reason as its description. */
function DispatchPlaceholder(): ReactNode {
  const { i18n } = useLingui();
  const hintId = useId();
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        disabled
        aria-describedby={hintId}
        title={i18n._('order-ops.detail-dispatch-hint')}
      >
        {i18n._('order-ops.detail-dispatch')}
      </Button>
      <span id={hintId} className="sr-only">
        {i18n._('order-ops.detail-dispatch-hint')}
      </span>
    </>
  );
}

/** Confirm and Edit when the server lists them, then the Dispatch placeholder and the More actions menu. */
function HeaderActions({ order, ready, busy, confirmPending, onConfirm, onSelect }: OrderHeaderProps): ReactNode {
  const { i18n } = useLingui();
  const allowed = new Set(order.allowedActions);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {allowed.has('confirm') && (
        <Button
          type="button"
          className="min-h-11"
          data-testid={ORDER_CONFIRM_TEST_ID}
          disabled={!ready || busy}
          aria-busy={confirmPending}
          onClick={onConfirm}
        >
          {i18n._('order-ops.detail-confirm')}
        </Button>
      )}
      {allowed.has('edit') && (
        <Link
          to={COD_ORDER_ROUTES.edit}
          params={{ orderId: order.id }}
          className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}
        >
          {i18n._('order-ops.detail-edit')}
        </Link>
      )}
      <DispatchPlaceholder />
      <ActionMenu allowedActions={order.allowedActions} disabled={!ready || busy} onSelect={onSelect} />
    </div>
  );
}

/** The order's identity and what the agent can do now. All of it renders the server's `allowedActions`. */
export function OrderHeader(props: OrderHeaderProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Pills order={props.order} />
        <span className="text-muted-foreground text-sm">{formatDateTime(props.order.createdAt, i18n.locale)}</span>
      </div>
      <HeaderActions {...props} />
    </div>
  );
}
