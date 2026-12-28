import { inPageCheckoutSettingsOf, STOREFRONT_PAGE_PATHS, type StorefrontLocale } from '@cod/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CartPage, type CartPageLabels } from '../../cart/cart-page';
import { CodForm, type CodFormSettings } from '../../checkout/cod-form';
import { codFormLabelsOf, variantNamesOf } from '../../checkout/cod-form-labels';
import { turnstileChallenge } from '../../config/storefront-env';
import { lineProblemTextsOf } from '../../i18n/line-problem-texts';
import { t } from '../../i18n/messages';
import { assetBase } from '../../images/asset-source';
import type { SectionProps, ThemePageData } from '../section-props';

function cartPageLabelsOf(locale: StorefrontLocale): CartPageLabels {
  return {
    empty: t(locale, 'cart.empty'),
    continueShopping: t(locale, 'cart.continue'),
    remove: t(locale, 'cart.remove'),
    subtotal: t(locale, 'cart.subtotal'),
    lineFallback: t(locale, 'cart.lineFallback'),
    quantity: t(locale, 'product.quantity'),
    increase: t(locale, 'product.increase'),
    decrease: t(locale, 'product.decrease'),
    lineProblems: lineProblemTextsOf(locale),
  };
}

/**
 * The cart lines; on the cart page priced by their own quote and followed by the link to checkout, on checkout priced
 * by the COD form's summary.
 */
function CartSummary({ locale, step }: { locale: StorefrontLocale; step: 'cart' | 'checkout' }): ReactNode {
  const toCheckout = (
    <Link href={STOREFRONT_PAGE_PATHS.checkout} className="button">
      {t(locale, 'cart.checkout')}
    </Link>
  );
  return (
    <CartPage
      locale={locale}
      labels={cartPageLabelsOf(locale)}
      assetBase={assetBase()}
      priced={step === 'cart'}
      next={step === 'cart' ? toCheckout : undefined}
    />
  );
}

const NO_LINE_NAMES: Readonly<Record<string, string>> = {};

/**
 * The COD form of a product or checkout page; labels, settings and the Turnstile challenge origin come from the
 * server, prices from quotes.
 */
function OrderForm({ data, settings }: { data: ThemePageData; settings: CodFormSettings }): ReactNode {
  const mode = data.checkoutStep === 'checkout' ? 'checkout' : 'product';
  const product = mode === 'product' ? data.product : undefined;
  if (mode === 'product' && product === undefined) return null;
  return (
    <CodForm
      mode={mode}
      locale={data.locale}
      labels={codFormLabelsOf(data.locale)}
      settings={settings}
      lineNames={product === undefined ? NO_LINE_NAMES : variantNamesOf(product)}
      challengeOrigin={turnstileChallenge()?.origin ?? null}
    />
  );
}

/**
 * The in-page checkout: on the cart page the cart and a link to checkout; on the product page the COD form for the
 * variant picked on the page; on the checkout page the cart and the COD form for it. The note and the starting
 * delivery type are section settings, the address the store's (D3306).
 */
export function InPageCheckout({ section, data }: SectionProps): ReactNode {
  const { locale, store } = data;
  const step = data.checkoutStep ?? 'product';
  const settings: CodFormSettings = {
    ...inPageCheckoutSettingsOf(section.settings),
    showAddress: store.showAddressField,
  };
  return (
    <div className="in-page-checkout">
      <h2>{t(locale, step === 'cart' ? 'cart.title' : 'checkout.title')}</h2>
      {step === 'product' ? null : <CartSummary locale={locale} step={step} />}
      {step === 'cart' ? null : <OrderForm data={data} settings={settings} />}
    </div>
  );
}
