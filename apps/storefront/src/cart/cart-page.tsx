'use client';

import { formatMoney, STOREFRONT_PAGE_PATHS, type StorefrontLocale } from '@cod/shared';
import Link from 'next/link';
import { type ReactNode, useMemo, useSyncExternalStore } from 'react';
import { buildCartQuoteBody, type QuoteFormValues } from '../checkout/quote-request';
import { useLiveQuote } from '../checkout/use-live-quote';
import {
  browserCartStorage,
  type CartLine,
  cartLinesOf,
  cartSnapshot,
  removeFromCart,
  subscribeCart,
  updateQuantity,
} from '../client/cart-store';
import { CheckoutLink } from './checkout-link';
import { CartLineRow, type CartLineRowLabels } from './cart-line-row';
import { blockingLineOf, cartLineViews } from './cart-lines';

/** The cart page's labels in the store's language, written by the server. */
export interface CartPageLabels extends CartLineRowLabels {
  readonly empty: string;
  /** The empty cart's way back to the products. */
  readonly continueShopping: string;
  readonly subtotal: string;
  /** The name of a line stored without a display snapshot. */
  readonly lineFallback: string;
}

export interface CartPageProps {
  readonly locale: StorefrontLocale;
  readonly labels: CartPageLabels;
  /** The asset base the server read, for line images. */
  readonly assetBase: string;
  /**
   * Whether the page asks its own quote for line prices. The checkout page says no: its COD form's summary already
   * prices the same lines with the destination, so a second quote would only cost a request.
   */
  readonly priced: boolean;
  readonly checkoutLabel?: string | undefined;
}

/** The server renders the empty cart: the cart lives in the browser only. */
const serverSnapshot = (): string | null => null;

/** A lines-only quote: no destination and no phone, so it prices the lines and offers before the form is filled. */
const NO_DESTINATION: QuoteFormValues = { phone: '', provinceCode: null, commune: null, deliveryType: 'home' };
const NO_CODES: readonly string[] = [];

function useCartLines(): readonly CartLine[] {
  const text = useSyncExternalStore(subscribeCart, cartSnapshot, serverSnapshot);
  return useMemo(() => cartLinesOf(text), [text]);
}

function editCart(edit: (storage: NonNullable<ReturnType<typeof browserCartStorage>>) => void): void {
  const storage = browserCartStorage();
  if (storage !== null) edit(storage);
}

/**
 * The cart kept in this browser: each line with its snapshot name and image, a quantity stepper and remove; prices
 * and the subtotal are fields of a server quote (ADR 0017), never computed here. An empty cart says so and links back
 * to the products, with no way to checkout.
 */
function EmptyCart({ labels }: { labels: CartPageLabels }): ReactNode {
  return (
    <div className="cart-empty">
      <p>{labels.empty}</p>
      <Link href={STOREFRONT_PAGE_PATHS.products} className="button">
        {labels.continueShopping}
      </Link>
    </div>
  );
}

export function CartPage({ locale, labels, assetBase, priced, checkoutLabel }: CartPageProps): ReactNode {
  const lines = useCartLines();
  const body = useMemo(() => (priced ? buildCartQuoteBody(NO_DESTINATION, lines, NO_CODES) : null), [priced, lines]);
  const { snapshot } = useLiveQuote(body);
  const { quote } = snapshot;
  if (lines.length === 0) return <EmptyCart labels={labels} />;
  const views = cartLineViews(lines, quote, labels.lineFallback);
  return (
    <div className="cart-page">
      <ul className="cart-lines">
        {views.map((line) => (
          <CartLineRow
            key={line.variantId}
            locale={locale}
            line={line}
            currency={quote?.currency ?? null}
            assetBase={assetBase}
            labels={labels}
            onQuantity={(variantId, quantity) => {
              editCart((storage) => updateQuantity(storage, variantId, quantity));
            }}
            onRemove={(variantId) => {
              editCart((storage) => removeFromCart(storage, variantId));
            }}
          />
        ))}
      </ul>
      {quote === null ? null : (
        <p className="cart-subtotal">
          {labels.subtotal}:{' '}
          <span data-testid="cart-subtotal">{formatMoney(locale, quote.subtotal, quote.currency)}</span>
        </p>
      )}
      {checkoutLabel === undefined ? null : (
        <CheckoutLink label={checkoutLabel} blockedBy={blockingLineOf(views, snapshot, body)?.variantId} />
      )}
    </div>
  );
}
