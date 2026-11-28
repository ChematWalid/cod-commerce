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

/**
 * The thank-you message after an order: with the order number and the amount to pay on delivery when this tab just
 * placed one, the generic message otherwise. The amount is the accepted order's, in its quote's currency.
 */
export function SuccessView({ locale, lastOrder }: SuccessViewProps): ReactNode {
  return (
    <div className="success-message">
      <h1>{formatMessage(locale, 'success.title')}</h1>
      {lastOrder === null ? null : (
        <>
          <p data-testid="order-number">{formatMessage(locale, 'success.orderNumber', { number: lastOrder.id })}</p>
          <p>
            {formatMessage(locale, 'checkout.codTotal', {
              total: formatMoney(locale, lastOrder.total, lastOrder.currency),
            })}
          </p>
        </>
      )}
      <p>{formatMessage(locale, 'success.body')}</p>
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
