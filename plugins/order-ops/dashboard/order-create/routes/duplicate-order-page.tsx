import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { ORDER_CREATE_TEST_ID } from '@cod/shared';
import type { ReactNode } from 'react';
import { codeOf, errorMessageIdOf } from '../../model/api-error';
import { useOrderStore } from '../../order-detail/hooks/use-order-store';
import type { OrderDetailDto } from '../../order-detail/dto';
import { useOrderDetail } from '../../order-detail/queries';
import { DuplicateBanner } from '../components/duplicate-banner';
import { FormFrame, FormLoadError, FormLoading, FormNotice } from '../components/form-frame';
import { OrderFormView } from '../components/order-form-view';
import { EDIT_BLOCKED_TEST_ID, ORDER_CREATE_PAGE_ID } from '../constants';
import type { PrefillDto } from '../dto';
import { useOrderForm } from '../hooks/use-order-form';
import { useOrderPricing } from '../hooks/use-order-pricing';
import { useOrderSubmit } from '../hooks/use-order-submit';
import { fieldErrorsOf, formOfPrefill } from '../model/form';
import { prefillProblemsOf, submitBlockOf } from '../model/pricing';
import { useDuplicatePrefill } from '../queries';

const NOT_FOUND_CODE = 'order-ops.order-not-found';
const NO_LOCKS = { contact: false, destination: false } as const;

interface DuplicateFormProps {
  readonly scope: StoreScope | null;
  readonly source: OrderDetailDto;
  readonly prefill: PrefillDto;
}

/** The copy's form: the source order's buyer and cart, priced today, placed only at the calculated total. */
function DuplicateForm({ scope, source, prefill }: DuplicateFormProps): ReactNode {
  const binding = useOrderForm(formOfPrefill(prefill, source));
  const { pricing, refresh } = useOrderPricing({
    kind: 'quote',
    scope,
    storeId: source.storeId,
    form: binding.form,
    prefillProblems: prefillProblemsOf(prefill),
  });
  const submit = useOrderSubmit({
    scope,
    target: { kind: 'duplicate', sourceId: source.id },
    form: binding.form,
    pricing,
    refreshPricing: refresh,
  });
  const errors = fieldErrorsOf(binding.form);
  const blockId = submitBlockOf({ hasStore: scope !== null, errors, pricing, changed: true });
  return (
    <OrderFormView
      binding={binding}
      scope={scope}
      pricing={pricing}
      submit={submit}
      blockId={blockId}
      locks={NO_LOCKS}
      linesLocked={false}
      mayTypeShipping={false}
      submitLabelId="order-ops.form-create-submit"
      top={
        <DuplicateBanner
          copiedFrom={prefill.copiedFrom}
          originalTotal={prefill.original.total}
          calculatedTotal={pricing.total ?? prefill.calculated.total}
        />
      }
    />
  );
}

/** Reads the source order, moves to its store, reads the prefill there, then shows the form. */
function DuplicateBody({ sourceId }: { readonly sourceId: string }): ReactNode {
  const detail = useOrderDetail(sourceId);
  const { scope } = useOrderStore(detail.data?.storeId);
  const prefill = useDuplicatePrefill(scope, sourceId);
  if (detail.isError && detail.data === undefined) {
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
  if (prefill.isError) {
    return <FormLoadError messageId={errorMessageIdOf(prefill.error)} onRetry={() => void prefill.refetch()} />;
  }
  if (detail.data === undefined || prefill.data === undefined) return <FormLoading />;
  return <DuplicateForm scope={scope} source={detail.data} prefill={prefill.data} />;
}

/** `/cod-orders/create?duplicate=<id>`: the create form started from an existing order. */
export function DuplicateOrderPage({ sourceId }: { readonly sourceId: string }): ReactNode {
  return (
    <FormFrame
      pageId={ORDER_CREATE_PAGE_ID}
      testId={ORDER_CREATE_TEST_ID}
      titleId="order-ops.form-duplicate-page-title"
    >
      <DuplicateBody sourceId={sourceId} />
    </FormFrame>
  );
}
