import { inPageCheckoutSettingsOf, STOREFRONT_PAGE_PATHS, type StorefrontLocale } from '@cod/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CodForm, type CodFormSettings } from '../../checkout/cod-form';
import { codFormLabelsOf, variantNamesOf } from '../../checkout/cod-form-labels';
import { CartView } from '../../client/cart-view';
import { t } from '../../i18n/messages';
import type { SectionProps, ThemePageData } from '../section-props';

function CartSummary({ locale }: { locale: StorefrontLocale }): ReactNode {
  return (
    <CartView
      labels={{
        empty: t(locale, 'cart.empty'),
        remove: t(locale, 'cart.remove'),
        quantity: t(locale, 'product.quantity'),
      }}
    />
  );
}

const NO_LINE_NAMES: Readonly<Record<string, string>> = {};

/** The COD form of a product or checkout page; labels and settings come from the server, prices from quotes. */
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
      {step === 'product' ? null : <CartSummary locale={locale} />}
      {step === 'cart' ? (
        <Link href={STOREFRONT_PAGE_PATHS.checkout} className="button">
          {t(locale, 'cart.checkout')}
        </Link>
      ) : (
        <OrderForm data={data} settings={settings} />
      )}
    </div>
  );
}
