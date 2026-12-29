'use client';

import { formatMoney, type PublicQuote, STOREFRONT_PAGE_PATHS, type StorefrontLocale } from '@cod/shared';
import Link from 'next/link';
import { type ReactNode, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { buildCartQuoteBody, type QuoteFormValues } from '../checkout/quote-request';
import { useChangedPacks } from '../checkout/use-changed-packs';
import { useLiveQuote } from '../checkout/use-live-quote';
import {
  browserCartStorage,
  type CartLine,
  cartLinesOf,
  cartSnapshot,
  choosePackAgain,
  removeFromCart,
  subscribeCart,
  updateQuantity,
} from '../client/cart-store';
import { goToCartLine } from '../client/order-form-focus';
import type { ChosenPack } from '../client/pack-selection';
import { CheckoutLink } from './checkout-link';
import { CartLineRow, type CartLineRowLabels } from './cart-line-row';
import { blockingLineOf, type CartLineView, cartLineViews, keyOnceChosen } from './cart-lines';

export interface CartPageLabels extends CartLineRowLabels {
  readonly empty: string;
  readonly continueShopping: string;
  readonly subtotal: string;
  readonly lineFallback: string;
}

export interface CartPageProps {
  readonly locale: StorefrontLocale;
  readonly labels: CartPageLabels;
  readonly assetBase: string;
  readonly priced: boolean;
  readonly checkoutLabel?: string | undefined;
}

const serverSnapshot = (): string | null => null;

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

function useChooseAgain(
  lines: readonly CartLine[],
  askAgain: () => void,
): (line: CartLineView, chosen: ChosenPack) => void {
  const chosenLine = useRef<string | null>(null);
  useEffect(() => {
    if (chosenLine.current !== null) goToCartLine(chosenLine.current);
    chosenLine.current = null;
  }, [lines]);
  return (line, chosen) => {
    const key = keyOnceChosen(line, chosen);
    if (key === line.key) {
      askAgain();
      goToCartLine(key);
    } else {
      chosenLine.current = key;
    }
    editCart((storage) => choosePackAgain(storage, line.key, chosen));
  };
}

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

interface CartSubtotalProps extends Pick<CartPageProps, 'locale' | 'labels'> {
  readonly quote: PublicQuote | null;
}

function CartSubtotal({ locale, labels, quote }: CartSubtotalProps): ReactNode {
  if (quote === null) return null;
  return (
    <p className="cart-subtotal">
      {labels.subtotal}: <span data-testid="cart-subtotal">{formatMoney(locale, quote.subtotal, quote.currency)}</span>
    </p>
  );
}

export function CartPage({ locale, labels, assetBase, priced, checkoutLabel }: CartPageProps): ReactNode {
  const lines = useCartLines();
  const body = useMemo(() => (priced ? buildCartQuoteBody(NO_DESTINATION, lines, NO_CODES) : null), [priced, lines]);
  const { snapshot, askAgain } = useLiveQuote(body);
  const { quote } = snapshot;
  useChangedPacks(quote);
  const chooseAgain = useChooseAgain(lines, askAgain);
  if (lines.length === 0) return <EmptyCart labels={labels} />;
  const views = cartLineViews(lines, snapshot, labels.lineFallback);
  return (
    <div className="cart-page">
      <ul className="cart-lines">
        {views.map((line) => (
          <CartLineRow
            key={line.key}
            locale={locale}
            line={line}
            currency={quote?.currency ?? null}
            assetBase={assetBase}
            labels={labels}
            onQuantity={(lineKey, quantity) => {
              editCart((storage) => updateQuantity(storage, lineKey, quantity));
            }}
            onRemove={(lineKey) => {
              editCart((storage) => removeFromCart(storage, lineKey));
            }}
            onChooseAgain={chooseAgain}
          />
        ))}
      </ul>
      <CartSubtotal locale={locale} labels={labels} quote={quote} />
      {checkoutLabel === undefined ? null : (
        <CheckoutLink label={checkoutLabel} blockedBy={blockingLineOf(views, snapshot, body)?.key} />
      )}
    </div>
  );
}
