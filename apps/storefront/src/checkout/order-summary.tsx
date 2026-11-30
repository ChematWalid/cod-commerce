import { formatMessage, formatMoney, type PublicQuote, type StorefrontLocale } from '@cod/shared';
import type { ReactNode } from 'react';

/** The summary's fixed labels in the store's language, written by the server. */
export interface OrderSummaryLabels {
  readonly summary: string;
  readonly subtotal: string;
  readonly discount: string;
  readonly delivery: string;
  readonly deliveryFree: string;
  readonly total: string;
}

export interface OrderSummaryProps {
  readonly locale: StorefrontLocale;
  readonly quote: PublicQuote;
  readonly labels: OrderSummaryLabels;
  /** A display name per variant id; a line without one shows its quantity only. */
  readonly lineNames: Readonly<Record<string, string>>;
  /** True while the quote was priced for the other delivery method: its delivery and totals are not this order's. */
  readonly methodPending?: boolean;
  /** True while the quote refuses the order (see `quoteRefusesOrder`): there is no delivery or total to pay to show. */
  readonly refused?: boolean;
}

/** The delivery cell of a quote: "free" when it costs nothing, else its price; none while the place is unresolved. */
export function deliveryPriceText(locale: StorefrontLocale, quote: PublicQuote, free: string): string | null {
  const { delivery } = quote;
  if (!delivery.resolved) return null;
  return delivery.freeShipping || delivery.price === 0 ? free : formatMoney(locale, delivery.price, quote.currency);
}

interface RowProps {
  readonly label: string;
  readonly value: string;
  readonly testId: string;
  /** The order total, shown larger on a rule; hidden totals leave no row styled as one. */
  readonly total?: boolean;
}

function Row({ label, value, testId, total = false }: RowProps): ReactNode {
  return (
    <div className={total ? 'summary-row summary-total' : 'summary-row'}>
      <dt>{label}</dt>
      <dd data-testid={testId}>{value}</dd>
    </div>
  );
}

function SummaryLines({ locale, quote, lineNames }: Omit<OrderSummaryProps, 'labels'>): ReactNode {
  return (
    <ul className="summary-lines">
      {quote.lines.map((line) => (
        <li key={line.key} data-variant-id={line.variantId}>
          <span>{lineNames[line.variantId] ?? ''}</span>
          <span>×{line.quantity}</span>
          <span>{formatMoney(locale, line.totalPrice, quote.currency)}</span>
        </li>
      ))}
    </ul>
  );
}

function Nudge({ locale, quote }: { locale: StorefrontLocale; quote: PublicQuote }): ReactNode {
  if (quote.nudge === null) return null;
  const saving = formatMoney(locale, quote.nudge.saving, quote.currency);
  return (
    <p className="summary-nudge">{formatMessage(locale, 'checkout.nudge', { count: quote.nudge.units, saving })}</p>
  );
}

/**
 * The order summary: every amount is a field of the server's quote, formatted in the quote's currency (ADR 0017,
 * D3312). Nothing here adds, subtracts or multiplies a price.
 */
export function OrderSummary({
  locale,
  quote,
  labels,
  lineNames,
  methodPending = false,
  refused = false,
}: OrderSummaryProps): ReactNode {
  const money = (amount: number): string => formatMoney(locale, amount, quote.currency);
  const delivery = deliveryPriceText(locale, quote, labels.deliveryFree);
  const totalsHidden = methodPending || refused;
  return (
    <section className="order-summary" aria-label={labels.summary}>
      <h3>{labels.summary}</h3>
      <SummaryLines locale={locale} quote={quote} lineNames={lineNames} />
      <dl>
        <Row label={labels.subtotal} value={money(quote.subtotal)} testId="summary-subtotal" />
        {quote.discountTotal > 0 ? (
          <Row label={labels.discount} value={`−${money(quote.discountTotal)}`} testId="summary-discount" />
        ) : null}
        {delivery === null || totalsHidden ? null : (
          <Row label={labels.delivery} value={delivery} testId="summary-delivery" />
        )}
        {totalsHidden ? null : <Row label={labels.total} value={money(quote.total)} testId="summary-total" total />}
      </dl>
      <Nudge locale={locale} quote={quote} />
      {totalsHidden ? null : (
        <p className="summary-cod">{formatMessage(locale, 'checkout.codTotal', { total: money(quote.total) })}</p>
      )}
    </section>
  );
}
