import { logClientIssue } from '../log/client-issue';
import {
  normalizeBuyerPhone,
  publicQuoteSchema,
  STOREFRONT_RELAY_PATHS,
  type StorefrontCartQuoteBodyInput,
} from '@cod/shared';
import type { FormValues } from './form-state';
import type { QuoteAnswer } from './live-quote';

/** One line to price: a variant and how many, never a price (ADR 0017). */
export interface QuoteLine {
  readonly variantId: string;
  readonly quantity: number;
}

/** The form values a quote reads: where, how and who; name, address and note never reach a quote. */
export type QuoteFormValues = Pick<FormValues, 'phone' | 'provinceCode' | 'commune' | 'deliveryType'>;

function destinationOf(values: QuoteFormValues): Pick<StorefrontCartQuoteBodyInput, 'destination'> {
  if (values.provinceCode === null) return {};
  return {
    destination: {
      provinceCode: values.provinceCode,
      ...(values.commune !== null && { townOns: values.commune.townOns }),
      stopdesk: values.deliveryType === 'desk',
    },
  };
}

/**
 * The cart-quote body of the form: the lines, the destination once a wilaya is chosen, the phone only once it reads
 * as a buyer mobile (sent in E.164), and the codes as typed. It never carries a price, a channel or a store; the
 * relay and the api own those. `null` when there is nothing to price.
 */
export function buildCartQuoteBody(
  values: QuoteFormValues,
  lines: readonly QuoteLine[],
  codes: readonly string[],
): StorefrontCartQuoteBodyInput | null {
  if (lines.length === 0) return null;
  const phone = normalizeBuyerPhone(values.phone);
  return {
    lines: lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
    ...destinationOf(values),
    ...(phone.ok && { phone: phone.e164 }),
    codes: [...codes],
  };
}

/**
 * `body` with the other delivery method, for the price of the radio not chosen (D3301); `null` without a destination.
 */
export function withStopdesk(
  body: StorefrontCartQuoteBodyInput,
  stopdesk: boolean,
): StorefrontCartQuoteBodyInput | null {
  const { destination } = body;
  if (destination === undefined || destination === null) return null;
  return { ...body, destination: { ...destination, stopdesk } };
}

/**
 * One cart quote through the same-origin relay. A refusal, or an answer that is not a public quote, is a failure:
 * the form then shows "could not compute the price", never a guess.
 */
export async function fetchCartQuote(
  fetchImpl: typeof fetch,
  body: StorefrontCartQuoteBodyInput,
  signal: AbortSignal,
): Promise<QuoteAnswer> {
  const response = await fetchImpl(STOREFRONT_RELAY_PATHS.cartQuote, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    // A 4xx refuses this cart; a 5xx is checkout broken for everyone, so it is reported (#554).
    if (response.status >= 500) logClientIssue('storefront.checkout.quote_failed');
    return { ok: false };
  }
  const parsed = publicQuoteSchema.safeParse(await response.json());
  if (!parsed.success) {
    logClientIssue('storefront.checkout.quote_failed');
    return { ok: false };
  }
  return { ok: true, quote: parsed.data, serverDate: response.headers.get('Date') };
}
