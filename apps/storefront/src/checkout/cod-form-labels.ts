import type { StorefrontLocale, StorefrontProduct } from '@cod/shared';
import { t } from '../i18n/messages';
import type { CodFormLabels } from './cod-form';
import { type CheckoutErrorKey, checkoutErrorKeys } from './form-state';

function errorLabelsOf(locale: StorefrontLocale): Readonly<Record<CheckoutErrorKey, string>> {
  const entries = checkoutErrorKeys().map((key) => [key, t(locale, key)] as const);
  return Object.fromEntries(entries) as Record<CheckoutErrorKey, string>;
}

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
    submitFailed: t(locale, 'checkout.submitFailed'),
    code: t(locale, 'checkout.code'),
    codeApply: t(locale, 'checkout.codeApply'),
    codeRemove: t(locale, 'cart.remove'),
    lineFallback: t(locale, 'cart.lineFallback'),
    notices: {
      notDelivered: t(locale, 'checkout.notDelivered'),
      unavailable: t(locale, 'checkout.unavailable'),
      quoteFailed: t(locale, 'checkout.quoteFailed'),
    },
    errors: errorLabelsOf(locale),
  };
}

/** The summary name of each variant of `product`: the product name, then its option names ("Wool Scarf · Red"). */
export function variantNamesOf(product: StorefrontProduct): Readonly<Record<string, string>> {
  const optionNames = new Map(product.optionGroups.flatMap((group) => group.options.map((o) => [o.code, o.name])));
  const entries = product.variants.map((variant) => {
    const options = variant.optionCodes.flatMap((code) => optionNames.get(code) ?? []);
    return [variant.id, [product.name, ...options].join(' · ')] as const;
  });
  return Object.fromEntries(entries);
}
