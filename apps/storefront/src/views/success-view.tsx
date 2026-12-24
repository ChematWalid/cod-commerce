'use client';

import { formatMessage, formatMoney, STOREFRONT_PAGE_PATHS, type StorefrontLocale } from '@cod/shared';
import Link from 'next/link';
import { type ReactNode, useMemo, useSyncExternalStore } from 'react';
import { LAST_ORDER_STORAGE_KEY } from '../checkout/constants';
import { browserSessionStorage, type LastOrder, lastOrderOf } from '../checkout/last-order';

export interface SuccessViewProps {
  readonly locale: StorefrontLocale;
  /** The order this tab just placed, or none on a direct visit. */
  readonly lastOrder: LastOrder | null;
}

/** Unicode left-to-right isolate (LRI … PDI): an Arabic sentence would otherwise move the `#` after the digits. */
const leftToRight = (text: string): string => `\u2066${text}\u2069`;

/** The number (when the order has one: a held order has none yet, D3411) and the amount to pay on delivery. */
function PlacedOrder({ locale, order }: { locale: StorefrontLocale; order: PlacedLastOrder }): ReactNode {
  return (
    <>
      {order.number === null ? null : (
        <p data-testid="order-number">
          {formatMessage(locale, 'success.orderNumber', { number: leftToRight(order.number) })}
        </p>
      )}
      <p>{formatMessage(locale, 'checkout.codTotal', { total: formatMoney(locale, order.total, order.currency) })}</p>
    </>
  );
}

type PlacedLastOrder = Extract<LastOrder, { status: 'placed' }>;

/** What happens next: a held order has no number yet, and the call confirms the order itself (issue 599). */
function nextStepOf(lastOrder: LastOrder | null): 'success.received' | 'success.held' | 'success.body' {
  if (lastOrder?.status === 'received') return 'success.received';
  return lastOrder?.number === null ? 'success.held' : 'success.body';
}

/**
 * The thank-you message after an order: with the order number and the amount to pay on delivery when this tab just
 * placed one, the generic message otherwise. The amount is the accepted order's, in its quote's currency. A submit
 * received while the database was down says its confirmation follows (D3424). A held order (no number) and a
 * received submit are titled "received", never "placed" (#344).
 */
export function SuccessView({ locale, lastOrder }: SuccessViewProps): ReactNode {
  const unnumbered = lastOrder?.status === 'received' || (lastOrder?.status === 'placed' && lastOrder.number === null);
  return (
    <div className="success-message">
      <div className="success-notice">
        <h1>{formatMessage(locale, unnumbered ? 'success.receivedTitle' : 'success.title')}</h1>
        {lastOrder?.status === 'placed' ? <PlacedOrder locale={locale} order={lastOrder} /> : null}
        <p>{formatMessage(locale, nextStepOf(lastOrder))}</p>
      </div>
      <Link href={STOREFRONT_PAGE_PATHS.products} className="button">
        {formatMessage(locale, 'success.continue')}
      </Link>
    </div>
  );
}

const noSubscription = (): (() => void) => () => undefined;
const storedLastOrder = (): string | null => browserSessionStorage()?.getItem(LAST_ORDER_STORAGE_KEY) ?? null;
const noStoredOrder = (): null => null;

/**
 * {@link SuccessView} with the order this tab saved on submit. The page shell stays cached per store: the order is
 * read in the browser only, so the server renders the generic message.
 */
export function SuccessOrder({ locale }: { readonly locale: StorefrontLocale }): ReactNode {
  const text = useSyncExternalStore(noSubscription, storedLastOrder, noStoredOrder);
  const lastOrder = useMemo(() => lastOrderOf(text), [text]);
  return <SuccessView locale={locale} lastOrder={lastOrder} />;
}
