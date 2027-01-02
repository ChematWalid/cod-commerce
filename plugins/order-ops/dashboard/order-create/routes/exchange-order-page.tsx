import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { ASK_KEPT_SEARCH, COD_ORDER_ROUTES, ORDER_CREATE_TEST_ID, returnedUnitIdOf } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { codeOf, errorMessageIdOf } from '../../model/api-error';
import { EXCHANGE_REASON_MESSAGE_IDS } from '../../model/return-messages';
import { FocusOnOpen } from '../../order-detail/components/focus-on-open';
import { PaidInFullQuestion } from '../../order-detail/components/paid-in-full';
import type { OrderDetailDto } from '../../order-detail/dto';
import { useExchangePrefill } from '../../order-detail/exchange-queries';
import { useOrderStore } from '../../order-detail/hooks/use-order-store';
import { usePaidInFull } from '../../order-detail/hooks/use-paid-in-full';
import { chosenUnitsOf, type PickLine, type Picks } from '../../order-detail/model/line-picks';
import { useOrderDetail } from '../../order-detail/queries';
import { ExchangeSummary, ReturnedSection } from '../components/exchange-sections';
import { FormFrame, FormLoadError, FormLoading, FormNotice } from '../components/form-frame';
import { OrderFormView } from '../components/order-form-view';
import { EDIT_BLOCKED_TEST_ID, ORDER_CREATE_PAGE_ID } from '../constants';
import type { ExchangePrefillDto } from '../dto';
import { useOrderForm } from '../hooks/use-order-form';
import { useOrderPricing } from '../hooks/use-order-pricing';
import { useOrderSubmit } from '../hooks/use-order-submit';
import { fieldErrorsOf, formOfPrefill } from '../model/form';
import { prefillProblemsOf, submitBlockOf } from '../model/pricing';

const NOT_FOUND_CODE = 'order-ops.order-not-found';
const NO_LOCKS = { contact: false, destination: false } as const;

interface ExchangeFormProps {
  readonly scope: StoreScope | null;
  readonly source: OrderDetailDto;
  readonly prefill: Extract<ExchangePrefillDto, { eligible: true }>;
  /** Reads the lines that can still come back again, after a refusal. */
  readonly onStale: () => void;
}

/** The duplicate's form and price, plus the units that come back; every amount is the server's. */
function useExchangeForm({ scope, source, prefill, onStale }: ExchangeFormProps) {
  const binding = useOrderForm(formOfPrefill(prefill, source));
  const [picks, setPicks] = useState<Picks>({});
  const lines: readonly PickLine[] = prefill.returnable.map((item) => {
    const { itemId, componentId, pack, label, unitPrice, quantity: max } = item;
    return { id: returnedUnitIdOf(item), itemId, componentId, pack, label, unitPrice, max };
  });
  const returned = chosenUnitsOf(lines, picks);
  const target = { scope, form: binding.form, orderId: source.id, returned };
  const prefillProblems = prefillProblemsOf(prefill);
  const { pricing, refresh } = useOrderPricing({ kind: 'exchange', ...target, prefillProblems });
  const submit = useOrderSubmit({
    scope,
    target: { kind: 'exchange', sourceId: source.id, returned },
    form: binding.form,
    pricing,
    refreshPricing: () => {
      onStale();
      refresh();
    },
  });
  const base = { hasStore: scope !== null, errors: fieldErrorsOf(binding.form), pricing, changed: true };
  const blockId = returned.length === 0 ? 'order-ops.exchange-block-returned' : submitBlockOf(base);
  return { binding, picks, setPicks, lines, pricing, submit, blockId };
}

function ExchangeForm(props: ExchangeFormProps): ReactNode {
  const { scope, source } = props;
  const { binding, picks, setPicks, lines, pricing, submit, blockId } = useExchangeForm(props);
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
      submitLabelId="order-ops.exchange-submit"
      linesTitleId="order-ops.exchange-new-title"
      totalLabelId="order-ops.exchange-total"
      top={<ReturnedSection lines={lines} picks={picks} disabled={submit.pending} onChange={setPicks} />}
      summaryExtra={
        <ExchangeSummary originalId={source.id} originalNumber={source.orderNumber ?? source.id} pricing={pricing} />
      }
    />
  );
}

function PaidThenExchange(props: ExchangeFormProps): ReactNode {
  const { i18n } = useLingui();
  const { scope, source } = props;
  const navigate = useNavigate();
  const paid = usePaidInFull(scope, source, () => {
    void navigate({ to: COD_ORDER_ROUTES.detail, params: { orderId: source.id }, search: ASK_KEPT_SEARCH });
  });
  if (paid.isAsked) return <PaidInFullQuestion paid={paid} offersYes />;
  const form = <ExchangeForm {...props} />;
  return paid.isAnswered ? <FocusOnOpen label={i18n._('order-ops.exchange-page-title')}>{form}</FocusOnOpen> : form;
}

/** A page that cannot be used, with the way back to the order. */
function Blocked({ bodyId, orderId }: { readonly bodyId: string; readonly orderId: string }): ReactNode {
  return (
    <FormNotice
      titleId="order-ops.exchange-blocked-title"
      bodyId={bodyId}
      testId={EDIT_BLOCKED_TEST_ID}
      backToOrderId={orderId}
    />
  );
}

/** Reads the order, moves to its store, asks whether it can be exchanged, then shows the form or why not. */
function ExchangeBody({ sourceId }: { readonly sourceId: string }): ReactNode {
  const detail = useOrderDetail(sourceId);
  const { scope } = useOrderStore(detail.data?.storeId);
  const prefill = useExchangePrefill(scope, sourceId, true);
  if (detail.isError && detail.data === undefined) {
    if (codeOf(detail.error) !== NOT_FOUND_CODE) {
      return <FormLoadError messageId="order-ops.error-load" onRetry={() => void detail.refetch()} />;
    }
    return (
      <FormNotice
        titleId="order-ops.detail-not-found-title"
        bodyId="order-ops.detail-not-found-body"
        testId={EDIT_BLOCKED_TEST_ID}
      />
    );
  }
  if (prefill.isError && prefill.data === undefined) {
    return <FormLoadError messageId={errorMessageIdOf(prefill.error)} onRetry={() => void prefill.refetch()} />;
  }
  if (detail.data === undefined || prefill.data === undefined) return <FormLoading />;
  if (!prefill.data.eligible) {
    return <Blocked bodyId={EXCHANGE_REASON_MESSAGE_IDS[prefill.data.reason]} orderId={sourceId} />;
  }
  return (
    <PaidThenExchange
      scope={scope}
      source={detail.data}
      prefill={prefill.data}
      onStale={() => void prefill.refetch()}
    />
  );
}

/** `/cod-orders/create?exchange=<id>`: a new order in exchange for goods of a delivered one. */
export function ExchangeOrderPage({ sourceId }: { readonly sourceId: string }): ReactNode {
  return (
    <FormFrame pageId={ORDER_CREATE_PAGE_ID} testId={ORDER_CREATE_TEST_ID} titleId="order-ops.exchange-page-title">
      <ExchangeBody sourceId={sourceId} />
    </FormFrame>
  );
}
