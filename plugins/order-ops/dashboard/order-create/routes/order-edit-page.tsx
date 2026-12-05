import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { idSchema, ORDER_EDIT_TEST_ID } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useParams } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { codeOf } from '../../model/api-error';
import type { OrderDetailDto } from '../../order-detail/dto';
import { useOrderStore } from '../../order-detail/hooks/use-order-store';
import { useOrderDetail } from '../../order-detail/queries';
import { FormFrame, FormLoadError, FormLoading, FormNotice } from '../components/form-frame';
import { OrderFormView } from '../components/order-form-view';
import { EDIT_BLOCKED_TEST_ID, ORDER_EDIT_PAGE_ID } from '../constants';
import { useEditForm } from '../hooks/use-edit-form';
import { blockedReasonOf } from '../model/edit-access';

const NOT_FOUND_CODE = 'order-ops.order-not-found';
const ORDER_ID_PARAM = 'orderId';

/** What a narrowed edit says it can still change; the rest of the form is shown but locked. */
function ReachNotice({ reach }: { readonly reach: string }): ReactNode {
  const { i18n } = useLingui();
  if (reach === 'all') return null;
  return (
    <p role="status" className="border-warning bg-warning/10 rounded-md border-s-4 p-3 text-sm text-pretty">
      {i18n._('order-ops.form-edit-reach-contact')}
    </p>
  );
}

function EditForm({
  order,
  scope,
  ready,
}: {
  readonly order: OrderDetailDto;
  readonly scope: StoreScope | null;
  readonly ready: boolean;
}): ReactNode {
  const form = useEditForm(order, scope, ready);
  return <OrderFormView {...form} top={<ReachNotice reach={order.editReach} />} />;
}

function EditBody({ orderId }: { readonly orderId: string }): ReactNode {
  const detail = useOrderDetail(orderId);
  const { state, scope } = useOrderStore(detail.data?.storeId);
  if (detail.isError) {
    if (codeOf(detail.error) === NOT_FOUND_CODE) {
      return (
        <FormNotice
          titleId="order-ops.detail-not-found-title"
          bodyId="order-ops.detail-not-found-body"
          testId={EDIT_BLOCKED_TEST_ID}
        />
      );
    }
    return <FormLoadError messageId="order-ops.error-load" onRetry={() => void detail.refetch()} />;
  }
  if (detail.data === undefined) return <FormLoading />;
  const blocked = blockedReasonOf(detail.data);
  if (blocked !== null) {
    return <FormNotice {...blocked} testId={EDIT_BLOCKED_TEST_ID} backToOrderId={detail.data.id} />;
  }
  return <EditForm key={detail.data.id} order={detail.data} scope={scope} ready={state === 'ready'} />;
}

/**
 * `/cod-orders/$orderId/edit`: the order's own form, prefilled. How far it reaches (all, contact and note, note only)
 * and whether a delivery price may be typed come from the server's answer; the page decides none of it.
 */
export function OrderEditPage(): ReactNode {
  const params: Record<string, string | undefined> = useParams({ strict: false });
  const parsed = idSchema.safeParse(params[ORDER_ID_PARAM]);
  return (
    <FormFrame pageId={ORDER_EDIT_PAGE_ID} testId={ORDER_EDIT_TEST_ID} titleId="order-ops.form-edit-title">
      {parsed.success ? (
        <EditBody orderId={parsed.data} />
      ) : (
        <FormNotice
          titleId="order-ops.detail-not-found-title"
          bodyId="order-ops.detail-not-found-body"
          testId={EDIT_BLOCKED_TEST_ID}
        />
      )}
    </FormFrame>
  );
}
