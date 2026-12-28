import type { StorefrontLocale, StorefrontProduct } from '@cod/shared';
import { lineTitle } from '../cart/cart-lines';
import { DISPLAY_NAME_SEPARATOR } from '../cart/constants';
import { t } from '../i18n/messages';
import { type LineProblemTexts, lineProblemTextsOf } from '../i18n/line-problem-texts';
import type { SubmitNoticeLabels } from './checkout-notice';
import type { DeliveryOptionsLabels } from './delivery-options';
import type { DiscountCodeLabels } from './discount-code';
import { type CheckoutErrorKey, checkoutErrorKeys } from './form-state';
import type { QuoteNotice } from './live-quote';
import type { OrderSummaryLabels } from './order-summary';

/** Every label of the form in the store's language, written by the server (no catalogue lookup per key here). */
export interface CodFormLabels
  extends OrderSummaryLabels, DeliveryOptionsLabels, DiscountCodeLabels, SubmitNoticeLabels {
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
  /** The heading of the list of the form's errors. */
  readonly errorSummary: string;
  /** The title of the framed Turnstile challenge, for screen readers. */
  readonly securityCheck: string;
  /** The summary name of a cart line stored without a display snapshot. */
  readonly lineFallback: string;
  readonly notices: Readonly<Record<QuoteNotice, string>>;
  readonly lineProblems: LineProblemTexts;
  readonly errors: Readonly<Record<CheckoutErrorKey, string>>;
}

function errorLabelsOf(locale: StorefrontLocale): Readonly<Record<CheckoutErrorKey, string>> {
  const entries = checkoutErrorKeys().map((key) => [key, t(locale, key)] as const);
  return Object.fromEntries(entries) as Record<CheckoutErrorKey, string>;
}

const noticesOf = (locale: StorefrontLocale): CodFormLabels['notices'] => ({
  notDelivered: t(locale, 'checkout.notDelivered'),
  unavailable: t(locale, 'checkout.lineProblem.not-available'),
  chooseAgain: t(locale, 'checkout.lineProblem.choice-needed'),
  quoteFailed: t(locale, 'checkout.quoteFailed'),
});

/** Every label of the COD form in the store's language, written on the server (ADR 0005). */
export function codFormLabelsOf(locale: StorefrontLocale): CodFormLabels {
  return {
    name: t(locale, 'checkout.name'),
    phone: t(locale, 'checkout.phone'),
    wilaya: t(locale, 'checkout.wilaya'),
    commune: t(locale, 'checkout.commune'),
    address: t(locale, 'checkout.address'),
    note: t(locale, 'checkout.note'),
    deskAvailable: t(locale, 'checkout.deskAvailable'),
    deliveryType: t(locale, 'checkout.deliveryType'),
    home: t(locale, 'checkout.home'),
    desk: t(locale, 'checkout.desk'),
    summary: t(locale, 'checkout.summary'),
    subtotal: t(locale, 'checkout.subtotal'),
    discount: t(locale, 'checkout.discount'),
    delivery: t(locale, 'checkout.delivery'),
    deliveryFree: t(locale, 'checkout.deliveryFree'),
    total: t(locale, 'checkout.total'),
    cod: t(locale, 'checkout.cod'),
    confirm: t(locale, 'checkout.confirm'),
    retry: t(locale, 'checkout.retry'),
    totalChanged: t(locale, 'checkout.totalChanged'),
    quoteUsed: t(locale, 'checkout.quoteUsed'),
    throttled: t(locale, 'checkout.throttled'),
    submitFailed: t(locale, 'checkout.submitFailed'),
    securityCheck: t(locale, 'checkout.securityCheck'),
    errorSummary: t(locale, 'checkout.errorSummary'),
    code: t(locale, 'checkout.code'),
    codeApply: t(locale, 'checkout.codeApply'),
    codeRemove: t(locale, 'cart.remove'),
    lineFallback: t(locale, 'cart.lineFallback'),
    notices: noticesOf(locale),
    lineProblems: lineProblemTextsOf(locale),
    errors: errorLabelsOf(locale),
  };
}

/** The summary name of each variant of `product`: the product name, then its option names ("Wool Scarf · Red"). */
export function variantNamesOf(product: StorefrontProduct): Readonly<Record<string, string>> {
  const optionNames = new Map(product.optionGroups.flatMap((group) => group.options.map((o) => [o.code, o.name])));
  const entries = product.variants.map((variant) => {
    const options = variant.optionCodes.flatMap((code) => optionNames.get(code) ?? []);
    return [variant.id, lineTitle({ name: product.name, variantLabel: options.join(DISPLAY_NAME_SEPARATOR) })] as const;
  });
  return Object.fromEntries(entries);
}
