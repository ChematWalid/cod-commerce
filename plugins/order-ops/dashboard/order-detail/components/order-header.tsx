import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { COD_ORDER_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { Button, buttonVariants, cn } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ConfirmCheckStatus } from '../../components/confirm-check-status';
import type { ConfirmCheck } from '../../hooks/use-confirm-check';
import { waitsForParcelAnswer } from '../../order-create/model/edit-access';
import { statusColorOf } from '../../model/colors';
import { ORDER_CONFIRM_TEST_ID, ORDER_DISPATCH_TEST_ID, UNMARK_SPAM_ACTION } from '../constants';
import type { OrderDetailDto } from '../dto';
import { formatDateTime } from '../model/format';
import { useOrderMenu } from '../hooks/use-order-menu';
import { DELIVERY_PILLS, PAYMENT_PILLS, pillOf, SPAM_PILL, STATUS_PILLS } from '../model/pills';
import { ActionMenu } from './action-menu';
import { ModelPill, Pill } from './atoms';

interface OrderHeaderProps {
  readonly order: OrderDetailDto;
  readonly scope: StoreScope | null;
  /** False until requests go to the order's store: nothing is sent before then. */
  readonly ready: boolean;
  readonly busy: boolean;
  readonly confirmPending: boolean;
  readonly confirmCheck: ConfirmCheck;
  readonly onSelect: (action: string) => void;
  readonly onDispatch: () => void;
  /** What the member must check on the order's parcel, shown under the pills. */
  readonly notice: ReactNode;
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

function NotSpamButton({ disabled, onClick }: { readonly disabled: boolean; readonly onClick: () => void }) {
  const { i18n } = useLingui();
  return (
    <Button type="button" variant="outline" className="min-h-11" disabled={disabled} onClick={onClick}>
      {i18n._('order-ops.action-not-spam')}
    </Button>
  );
}

function DispatchButton({ disabled, onClick }: { readonly disabled: boolean; readonly onClick: () => void }) {
  const { i18n } = useLingui();
  return (
    <Button
      type="button"
      variant="outline"
      className="min-h-11"
      data-testid={ORDER_DISPATCH_TEST_ID}
      disabled={disabled}
      onClick={onClick}
    >
      {i18n._('order-ops.detail-dispatch')}
    </Button>
  );
}

function EditLink({ order }: { readonly order: OrderDetailDto }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Link
      to={COD_ORDER_ROUTES.edit}
      params={{ orderId: order.id }}
      className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}
    >
      {i18n._(waitsForParcelAnswer(order) ? 'order-ops.detail-edit-contact-note' : 'order-ops.detail-edit')}
    </Link>
  );
}

/** Confirm and Edit when the server lists them, Dispatch and the More actions menu. */
function HeaderActions(props: OrderHeaderProps): ReactNode {
  const { order, scope, ready, busy, confirmPending, confirmCheck, onSelect, onDispatch } = props;
  const menu = useOrderMenu(scope, order);
  const { i18n } = useLingui();
  const allowed = new Set(order.allowedActions);
  const disabled = !ready || busy;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {allowed.has('confirm') && (
        <Button
          type="button"
          className="min-h-11"
          data-testid={ORDER_CONFIRM_TEST_ID}
          disabled={disabled}
          aria-busy={confirmPending || confirmCheck.checking}
          onClick={confirmCheck.start}
        >
          {i18n._('order-ops.detail-confirm')}
        </Button>
      )}
      {(allowed.has('edit') || allowed.has('edit_items')) && <EditLink order={order} />}
      {allowed.has(UNMARK_SPAM_ACTION) && (
        <NotSpamButton
          disabled={disabled}
          onClick={() => {
            onSelect(UNMARK_SPAM_ACTION);
          }}
        />
      )}
      {allowed.has('dispatch') && <DispatchButton disabled={disabled} onClick={onDispatch} />}
      <ActionMenu allowedActions={menu.actions} blocked={menu.blocked} disabled={disabled} onSelect={onSelect} />
      <ConfirmCheckStatus checking={confirmCheck.checking} />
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
      {props.notice}
      <HeaderActions {...props} />
    </div>
  );
}
