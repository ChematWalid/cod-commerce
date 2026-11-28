'use client';

import type { DeliveryType, StorefrontCartQuoteBodyInput, StorefrontLocale } from '@cod/shared';
import { type Dispatch, type SyntheticEvent, type ReactNode, useMemo, useReducer, useSyncExternalStore } from 'react';
import { cartLinesOf, cartSnapshot, subscribeCart } from '../client/cart-store';
import { type ProductSelection, selectionSnapshot, subscribeSelection } from '../client/product-selection';
import { CommuneSelect, TextField, WilayaSelect } from './cod-form-fields';
import { COD_FORM_ID } from './constants';
import { DeliveryOptions, type DeliveryOptionsLabels } from './delivery-options';
import {
  type CheckoutErrorKey,
  deliveryAvailability,
  type FormAction,
  formReducer,
  type FormState,
  initialFormState,
} from './form-state';
import { type LiveQuoteSnapshot, type QuoteNotice, quoteVerdict } from './live-quote';
import { deliveryPriceText, OrderSummary, type OrderSummaryLabels } from './order-summary';
import { buildCartQuoteBody, type QuoteLine, withStopdesk } from './quote-request';
import { useLiveQuote } from './use-live-quote';
import { useCommunes, useProvinces } from './use-provinces';

/** Every label of the form in the store's language, written by the server (no catalogue lookup per key here). */
export interface CodFormLabels extends OrderSummaryLabels, DeliveryOptionsLabels {
  readonly name: string;
  readonly phone: string;
  readonly wilaya: string;
  readonly commune: string;
  readonly address: string;
  readonly note: string;
  readonly deskAvailable: string;
  readonly cod: string;
  readonly confirm: string;
  readonly retry: string;
  readonly notices: Readonly<Record<QuoteNotice, string>>;
  readonly errors: Readonly<Record<CheckoutErrorKey, string>>;
}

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
  /** A display name per variant id, for the summary lines. */
  readonly lineNames: Readonly<Record<string, string>>;
}

/** No discount code on this form yet; the checkout page adds the code field. */
const NO_CODES: readonly string[] = [];
const NO_LINES: readonly QuoteLine[] = [];
const noSnapshot = (): null => null;

function linesOfSelection(selection: ProductSelection | null): readonly QuoteLine[] {
  return selection === null ? NO_LINES : [{ variantId: selection.variantId, quantity: selection.quantity }];
}

/** The lines the form orders: the page's picked variant, or the cart kept in this browser. */
function useFormLines(mode: CodFormProps['mode']): readonly QuoteLine[] {
  const selection = useSyncExternalStore(subscribeSelection, selectionSnapshot, noSnapshot);
  const cartText = useSyncExternalStore(subscribeCart, cartSnapshot, noSnapshot);
  return useMemo(
    () => (mode === 'product' ? linesOfSelection(selection) : cartLinesOf(cartText)),
    [mode, selection, cartText],
  );
}

/** The selected method's quote and the other method's (D3301): the radios show both prices, the summary the first. */
function useQuotes(state: FormState, lines: readonly QuoteLine[]) {
  const { values } = state;
  const body = useMemo(() => buildCartQuoteBody(values, lines, NO_CODES), [values, lines]);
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
  return { selected: selected.snapshot, other: other.snapshot, retry };
}

function radioPrices(
  locale: StorefrontLocale,
  state: FormState,
  quotes: { selected: LiveQuoteSnapshot; other: LiveQuoteSnapshot },
  free: string,
): Record<DeliveryType, string | null> {
  const priceOf = (snapshot: LiveQuoteSnapshot): string | null =>
    snapshot.quote === null ? null : deliveryPriceText(locale, snapshot.quote, free);
  const selectedPrice = priceOf(quotes.selected);
  const otherPrice = priceOf(quotes.other);
  return state.values.deliveryType === 'home'
    ? { home: selectedPrice, desk: otherPrice }
    : { home: otherPrice, desk: selectedPrice };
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

interface NoticeProps {
  readonly notice: QuoteNotice | null;
  readonly labels: CodFormLabels;
  readonly onRetry: () => void;
}

function Notice({ notice, labels, onRetry }: NoticeProps): ReactNode {
  if (notice === null) return null;
  return (
    <p className="checkout-notice" role="status">
      {labels.notices[notice]}
      {notice === 'quoteFailed' ? (
        <button type="button" className="checkout-retry" onClick={onRetry}>
          {labels.retry}
        </button>
      ) : null}
    </p>
  );
}

/**
 * The cash-on-delivery form (P3.S3): name, phone, wilaya → commune, home or desk with each one's live price, the
 * address and note when asked for, and the server-priced summary. It holds no business rule: every amount comes from
 * a cart quote, every place from the store's geo data; submit waits for a signed, deliverable quote.
 */
export function CodForm(props: CodFormProps): ReactNode {
  const { locale, labels, settings, lineNames, mode } = props;
  const [state, dispatch] = useReducer(formReducer, settings, (start: CodFormSettings) =>
    initialFormState({ defaultDeliveryType: start.defaultDeliveryType, requireAddress: start.showAddress }),
  );
  const quotes = useQuotes(state, useFormLines(mode));
  const verdict = quoteVerdict(quotes.selected);
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    dispatch({ type: 'validateAll' });
  };
  const fieldsProps = { props, state, dispatch };
  return (
    <form id={COD_FORM_ID} className="cod-form" noValidate onSubmit={submit}>
      <TextFields {...fieldsProps} fields={['name', 'phone']} />
      <PlaceFields {...fieldsProps} />
      <DeliveryOptions
        selected={state.values.deliveryType}
        open={deliveryAvailability(state.values.commune)}
        prices={radioPrices(locale, state, quotes, labels.deliveryFree)}
        labels={labels}
        onSelect={(deliveryType) => {
          dispatch({ type: 'selectDelivery', deliveryType });
        }}
      />
      <TextFields {...fieldsProps} fields={trailingFields(settings)} />
      {quotes.selected.quote === null ? null : (
        <OrderSummary locale={locale} quote={quotes.selected.quote} labels={labels} lineNames={lineNames} />
      )}
      <Notice notice={verdict.notice} labels={labels} onRetry={quotes.retry} />
      <p>{labels.cod}</p>
      <button type="submit" className="button" disabled={!verdict.canSubmit}>
        {labels.confirm}
      </button>
    </form>
  );
}
