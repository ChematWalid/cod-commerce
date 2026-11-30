'use client';

import type { DeliveryType, StorefrontCartQuoteBodyInput, StorefrontLocale } from '@cod/shared';
import {
  type Dispatch,
  type SyntheticEvent,
  type ReactNode,
  useMemo,
  useReducer,
  useState,
  useSyncExternalStore,
} from 'react';
import { lineNamesOf } from '../cart/cart-lines';
import { type CartLine, cartLinesOf, cartSnapshot, subscribeCart } from '../client/cart-store';
import { type ProductSelection, selectionSnapshot, subscribeSelection } from '../client/product-selection';
import { QuoteNoticeLine, SubmitNoticeLine } from './checkout-notice';
import { CommuneSelect, TextField, WilayaSelect } from './cod-form-fields';
import type { CodFormLabels } from './cod-form-labels';
import { COD_FORM_ID } from './constants';
import { DeliveryOptions } from './delivery-options';
import { DiscountCode } from './discount-code';
import { ErrorSummary } from './error-summary';
import {
  type CheckoutErrorKey,
  deliveryAvailability,
  type FormAction,
  formReducer,
  type FormState,
  initialFormState,
  isFormComplete,
  isRequired,
} from './form-state';
import { quoteRefusesOrder, quoteVerdict } from './live-quote';
import { deliveryPriceText, OrderSummary } from './order-summary';
import { buildCartQuoteBody, withStopdesk } from './quote-request';
import { quotesDeliveryType, radioPrices } from './radio-prices';
import { useTurnstileFrame } from './turnstile-frame';
import { useAbandonedCheckout } from './use-abandoned-checkout';
import { useLiveQuote } from './use-live-quote';
import { useCommunes, useProvinces } from './use-provinces';
import { useSubmitOrder } from './use-submit-order';

/** What the store and the section decide about the form (D3306). */
export interface CodFormSettings {
  readonly showAddress: boolean;
  readonly showNote: boolean;
  readonly defaultDeliveryType: DeliveryType;
}

export interface CodFormProps {
  /** `product`: orders the variant picked on the page; `checkout`: orders the cart. */
  readonly mode: 'product' | 'checkout';
  readonly locale: StorefrontLocale;
  readonly labels: CodFormLabels;
  readonly settings: CodFormSettings;
  /** A display name per variant id, for the summary lines of `product` mode; `checkout` names the cart's lines. */
  readonly lineNames: Readonly<Record<string, string>>;
  /** The Turnstile challenge page's origin, or `null` when none is configured: orders then go without a token. */
  readonly challengeOrigin: string | null;
}

const NO_CODES: readonly string[] = [];
const NO_LINES: readonly CartLine[] = [];
const noSnapshot = (): null => null;

function linesOfSelection(selection: ProductSelection | null): readonly CartLine[] {
  return selection === null ? NO_LINES : [{ variantId: selection.variantId, quantity: selection.quantity }];
}

/** The lines the form orders: the page's picked variant, or the cart kept in this browser. */
function useFormLines(mode: CodFormProps['mode']): readonly CartLine[] {
  const selection = useSyncExternalStore(subscribeSelection, selectionSnapshot, noSnapshot);
  const cartText = useSyncExternalStore(subscribeCart, cartSnapshot, noSnapshot);
  return useMemo(
    () => (mode === 'product' ? linesOfSelection(selection) : cartLinesOf(cartText)),
    [mode, selection, cartText],
  );
}

/** The selected method's quote and the other method's (D3301): the radios show both prices, the summary the first. */
function useQuotes(state: FormState, lines: readonly CartLine[], codes: readonly string[]) {
  const { values } = state;
  const body = useMemo(() => buildCartQuoteBody(values, lines, codes), [values, lines, codes]);
  const otherBody = useMemo(
    (): StorefrontCartQuoteBodyInput | null =>
      body === null ? null : withStopdesk(body, values.deliveryType !== 'desk'),
    [body, values.deliveryType],
  );
  const selected = useLiveQuote(body);
  const other = useLiveQuote(otherBody);
  const retry = (): void => {
    selected.retry();
    other.retry();
  };
  return { selected: selected.snapshot, other: other.snapshot, retry, adopt: selected.adopt };
}

function PlaceFields({ props, state, dispatch }: FieldsProps): ReactNode {
  const { locale, labels } = props;
  const { values, errors } = state;
  const provinces = useProvinces();
  const towns = useCommunes(values.provinceCode);
  const errorText = (key: CheckoutErrorKey | undefined): string | undefined =>
    key === undefined ? undefined : labels.errors[key];
  return (
    <>
      <WilayaSelect
        locale={locale}
        label={labels.wilaya}
        provinces={provinces}
        value={values.provinceCode}
        error={errorText(errors.wilaya)}
        onSelect={(provinceCode) => {
          dispatch({ type: 'selectWilaya', provinceCode });
        }}
        onBlur={() => {
          dispatch({ type: 'blur', field: 'wilaya' });
        }}
      />
      <CommuneSelect
        locale={locale}
        label={labels.commune}
        deskAvailable={labels.deskAvailable}
        towns={towns}
        value={values.commune}
        error={errorText(errors.commune)}
        onSelect={(commune) => {
          dispatch({ type: 'selectCommune', commune });
        }}
        onBlur={() => {
          dispatch({ type: 'blur', field: 'commune' });
        }}
      />
    </>
  );
}

interface FieldsProps {
  readonly props: CodFormProps;
  readonly state: FormState;
  readonly dispatch: Dispatch<FormAction>;
}

function TextFields({ props, state, dispatch, fields }: FieldsProps & { fields: readonly TextFieldName[] }): ReactNode {
  const { labels } = props;
  return fields.map((field) => {
    const key = state.errors[field];
    return (
      <TextField
        key={field}
        field={field}
        label={labels[field]}
        value={state.values[field]}
        required={isRequired(field, state)}
        error={key === undefined ? undefined : labels.errors[key]}
        onEdit={(value) => {
          dispatch({ type: 'edit', field, value });
        }}
        onBlur={() => {
          dispatch({ type: 'blur', field });
        }}
      />
    );
  });
}

type TextFieldName = 'name' | 'phone' | 'address' | 'note';

function trailingFields(settings: CodFormSettings): readonly TextFieldName[] {
  return [...(settings.showAddress ? (['address'] as const) : []), ...(settings.showNote ? (['note'] as const) : [])];
}

/** The lines, codes and quotes of the form; `checkout` orders the cart with its codes and names its lines. */
function useOrder({ mode, labels, lineNames }: CodFormProps, state: FormState) {
  const [codes, setCodes] = useState<readonly string[]>(NO_CODES);
  const lines = useFormLines(mode);
  const quoteCodes = mode === 'checkout' ? codes : NO_CODES;
  const quotes = useQuotes(state, lines, quoteCodes);
  const summaryNames = useMemo(
    () => (mode === 'checkout' ? lineNamesOf(lines, labels.lineFallback) : lineNames),
    [mode, lines, labels.lineFallback, lineNames],
  );
  return { lines, quotes, codes, quoteCodes, setCodes, summaryNames };
}

type Order = ReturnType<typeof useOrder>;

interface QuoteBlockProps {
  readonly props: CodFormProps;
  readonly order: Order;
  readonly state: FormState;
  readonly form: FormSubmit;
}

/** The checkout's code field, then the summary of the selected method's quote. */
function QuoteBlock({ props, order, state, form }: QuoteBlockProps): ReactNode {
  const { locale, labels, mode } = props;
  const { selected } = order.quotes;
  const { quote } = selected;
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
          methodPending={methodPending}
          refused={quoteRefusesOrder(form.verdict)}
        />
      )}
    </>
  );
}

/** The form's submit: every field is validated, then the order is placed once the quote allows it. */
function useFormSubmit(props: CodFormProps, state: FormState, dispatch: Dispatch<FormAction>, order: Order) {
  const turnstile = useTurnstileFrame(props.challengeOrigin, props.labels.securityCheck, props.locale);
  const submitter = useSubmitOrder(turnstile.takeToken);
  const verdict = quoteVerdict(order.quotes.selected);
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    dispatch({ type: 'validateAll' });
    if (submitter.status === 'submitting' || !verdict.canSubmit || !isFormComplete(state)) return;
    const { lines, quoteCodes: codes, quotes } = order;
    submitter.submit({ mode: props.mode, state, lines, codes, held: quotes.selected, adopt: quotes.adopt });
  };
  const { status, retryAfterSeconds, markInput } = submitter;
  return { verdict, submit, status, retryAfterSeconds, markInput, challengeFrame: turnstile.frame };
}

type FormSubmit = ReturnType<typeof useFormSubmit>;

/** Why the quote or the last submit blocks the order, the cash-on-delivery line, and the confirm button. */
function FormFooter({ props, order, form }: { props: CodFormProps; order: Order; form: FormSubmit }): ReactNode {
  const { labels, locale } = props;
  const submitting = form.status === 'submitting';
  return (
    <>
      <QuoteNoticeLine
        notice={form.verdict.notice}
        text={labels.notices}
        retryLabel={labels.retry}
        onRetry={order.quotes.retry}
      />
      <SubmitNoticeLine locale={locale} labels={labels} submit={form} />
      <p>{labels.cod}</p>
      {form.challengeFrame}
      {/* Tappable while the form is incomplete, so a tap says what is missing (#454); the submit itself waits. */}
      <button type="submit" className="button" disabled={submitting} aria-busy={submitting}>
        {labels.confirm}
      </button>
    </>
  );
}

/**
 * The cash-on-delivery form (P3.S3): name, phone, wilaya → commune, home or desk with each one's live price, the
 * address and note when asked for, the discount code on checkout, and the server-priced summary. It holds no business
 * rule: every amount comes from a cart quote, every place from the store's geo data; submit waits for a signed,
 * deliverable quote, then re-quotes when the token or the form moved on (D3315).
 */
export function CodForm(props: CodFormProps): ReactNode {
  const { locale, labels, settings } = props;
  const [state, dispatch] = useReducer(formReducer, settings, (start: CodFormSettings) =>
    initialFormState({ defaultDeliveryType: start.defaultDeliveryType, requireAddress: start.showAddress }),
  );
  const order = useOrder(props, state);
  const form = useFormSubmit(props, state, dispatch, order);
  useAbandonedCheckout(state.values, order.lines, form.status !== 'submitting');
  const fieldsProps = { props, state, dispatch };
  return (
    <form id={COD_FORM_ID} className="cod-form" noValidate onSubmit={form.submit} onInputCapture={form.markInput}>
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
