'use client';

import type { DeliveryType, StorefrontLocale } from '@cod/shared';
import {
  type Dispatch,
  type SyntheticEvent,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { packedLinesOf } from '../cart/packed-list';
import { goToPackChoice, holdsFocus } from '../client/order-form-focus';
import { type BuyerFieldsProps, PlaceFields, type TextFieldName, TextFields } from './buyer-fields';
import { QuoteNoticeLine, SubmitNoticeLine } from './checkout-notice';
import type { CodFormLabels } from './cod-form-labels';
import { ConfirmOrder } from './confirm-order';
import { COD_FORM_ID } from './constants';
import { DeliveryOptions } from './delivery-options';
import { DiscountCode } from './discount-code';
import { ErrorSummary } from './error-summary';
import {
  deliveryAvailability,
  type FormAction,
  formReducer,
  type FormState,
  initialFormState,
  isFormComplete,
} from './form-state';
import { LineProblemsNotice } from './line-problems-notice';
import { quoteRefusesOrder, quoteVerdict } from './live-quote';
import { deliveryPriceText, OrderSummary } from './order-summary';
import { PickedPackNotice, RefusedPacks } from './pack-notice';
import { quotesDeliveryType, radioPrices } from './radio-prices';
import { useTurnstileFrame } from './turnstile-frame';
import { useAbandonedCheckout } from './use-abandoned-checkout';
import { type Order, type OrderMode, useOrder } from './use-order';
import { useSubmitOrder } from './use-submit-order';

export interface CodFormSettings {
  readonly showAddress: boolean;
  readonly showNote: boolean;
  readonly defaultDeliveryType: DeliveryType;
}

export interface CodFormProps {
  readonly mode: OrderMode;
  readonly locale: StorefrontLocale;
  readonly labels: CodFormLabels;
  readonly settings: CodFormSettings;
  readonly lineNames: Readonly<Record<string, string>>;
  readonly challengeOrigin: string | null;
  readonly assetBase: string;
}

function trailingFields(settings: CodFormSettings): readonly TextFieldName[] {
  return [...(settings.showAddress ? (['address'] as const) : []), ...(settings.showNote ? (['note'] as const) : [])];
}

interface QuoteBlockProps {
  readonly props: CodFormProps;
  readonly order: Order;
  readonly state: FormState;
  readonly form: FormSubmit;
}

function QuoteBlock({ props, order, state, form }: QuoteBlockProps): ReactNode {
  const { locale, labels, mode } = props;
  const { selected } = order.quotes;
  const { quote } = selected;
  const packedLines = useMemo(() => packedLinesOf(order.lines), [order.lines]);
  const methodPending = !quotesDeliveryType(selected, state.values.deliveryType);
  return (
    <>
      {mode === 'checkout' ? (
        <DiscountCode locale={locale} labels={labels} codes={order.codes} quote={quote} onChange={order.setCodes} />
      ) : null}
      {quote === null ? null : (
        <OrderSummary
          locale={locale}
          quote={quote}
          labels={labels}
          lineNames={order.summaryNames}
          packedLines={packedLines}
          methodPending={methodPending}
          refused={quoteRefusesOrder(form.verdict)}
        />
      )}
    </>
  );
}

function confirmPack(mode: OrderMode, { isChoiceNeeded, quotes }: Order): void {
  if (mode === 'product' && !isChoiceNeeded) quotes.askAgain();
  else goToPackChoice();
}

function useFormSubmit(props: CodFormProps, state: FormState, dispatch: Dispatch<FormAction>, order: Order) {
  const turnstile = useTurnstileFrame(props.challengeOrigin, props.labels.securityCheck, props.locale);
  const submitter = useSubmitOrder(turnstile.takeToken);
  const verdict = quoteVerdict(order.quotes.selected);
  const waitsForPack = order.isChoiceNeeded || verdict.notice === 'chooseAgain';
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    dispatch({ type: 'validateAll' });
    if (submitter.status === 'submitting' || !isFormComplete(state)) return;
    if (waitsForPack) confirmPack(props.mode, order);
    if (waitsForPack || !verdict.canSubmit) return;
    const { lines, quoteCodes: codes, quotes } = order;
    submitter.submit({ mode: props.mode, state, lines, codes, held: quotes.selected, adopt: quotes.adopt });
  };
  const { status, retryAfterSeconds, markInput } = submitter;
  return { verdict, waitsForPack, submit, status, retryAfterSeconds, markInput, challengeFrame: turnstile.frame };
}

type FormSubmit = ReturnType<typeof useFormSubmit>;

function FormFooter({ props, order, form }: { props: CodFormProps; order: Order; form: FormSubmit }): ReactNode {
  const { labels, locale, mode } = props;
  const PackNotice = mode === 'product' ? PickedPackNotice : RefusedPacks;
  return (
    <>
      {form.waitsForPack ? (
        <PackNotice
          locale={locale}
          assetBase={props.assetBase}
          texts={labels.lineProblems}
          lineFallback={labels.lineFallback}
          order={order}
        />
      ) : (
        <QuoteNoticeLine
          notice={form.verdict.notice}
          text={labels.notices}
          retryLabel={labels.retry}
          onRetry={order.quotes.retry}
        />
      )}
      <SubmitNoticeLine locale={locale} labels={labels} submit={form} />
      <p>{labels.cod}</p>
      {form.challengeFrame}
      <ConfirmOrder
        locale={locale}
        label={labels.confirm}
        isBusy={form.status === 'submitting'}
        isPackChanged={order.isPackChanged}
      />
    </>
  );
}

export function CodForm(props: CodFormProps): ReactNode {
  const { labels, settings } = props;
  const [state, dispatch] = useReducer(formReducer, settings, (start: CodFormSettings) =>
    initialFormState({ defaultDeliveryType: start.defaultDeliveryType, requireAddress: start.showAddress }),
  );
  const { mode, lineNames } = props;
  const order = useOrder({ mode, lineNames, lineFallback: labels.lineFallback }, state);
  const form = useFormSubmit(props, state, dispatch, order);
  const focusWasInForm = useRef(false);
  useAbandonedCheckout(state.values, order.wantedLines, form.status !== 'submitting');
  if (form.verdict.notice === 'unavailable') {
    return (
      <LineProblemsNotice
        problems={order.quotes.selected.quote?.lineProblems ?? []}
        lineNames={order.summaryNames}
        texts={labels.lineProblems}
        fallback={labels.notices.unavailable}
        takesFocus={focusWasInForm}
      />
    );
  }
  return <OrderFields {...{ props, state, dispatch, order, form, focusWasInForm }} />;
}

type OrderFieldsProps = Pick<BuyerFieldsProps, 'state' | 'dispatch'> & {
  readonly props: CodFormProps;
  readonly order: Order;
  readonly form: FormSubmit;
  readonly focusWasInForm: RefObject<boolean>;
};

function useFocusMemory(focusWasInForm: RefObject<boolean>): RefObject<HTMLFormElement | null> {
  const formRef = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    const form = formRef.current;
    return () => {
      focusWasInForm.current = holdsFocus(form);
    };
  }, [focusWasInForm]);
  return formRef;
}

function OrderFields({ props, state, dispatch, order, form, focusWasInForm }: OrderFieldsProps): ReactNode {
  const { locale, labels, settings } = props;
  const fieldsProps = { locale, labels, state, dispatch };
  const formRef = useFocusMemory(focusWasInForm);
  return (
    <form
      ref={formRef}
      id={COD_FORM_ID}
      className="cod-form"
      noValidate
      onSubmit={form.submit}
      onInputCapture={form.markInput}
    >
      {state.submitted ? (
        <ErrorSummary title={labels.errorSummary} errors={state.errors} messages={labels.errors} />
      ) : null}
      <TextFields {...fieldsProps} fields={['name', 'phone']} />
      <PlaceFields {...fieldsProps} />
      <DeliveryOptions
        selected={state.values.deliveryType}
        open={deliveryAvailability(state.values.commune)}
        prices={radioPrices([order.quotes.selected, order.quotes.other], (quote) =>
          deliveryPriceText(locale, quote, labels.deliveryFree),
        )}
        labels={labels}
        onSelect={(deliveryType) => {
          dispatch({ type: 'selectDelivery', deliveryType });
        }}
      />
      <TextFields {...fieldsProps} fields={trailingFields(settings)} />
      <QuoteBlock props={props} order={order} state={state} form={form} />
      <FormFooter props={props} order={order} form={form} />
    </form>
  );
}
