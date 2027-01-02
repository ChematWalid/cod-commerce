import { formatMessage, type StorefrontLocale } from '@cod/shared';
import type { ReactNode } from 'react';
import type { QuoteNotice } from './live-quote';
import type { SubmitStatus } from './use-submit-order';

export interface QuoteNoticeProps {
  readonly notice: QuoteNotice | null;
  readonly text: Readonly<Record<QuoteNotice, string>>;
  readonly retryLabel: string;
  readonly onRetry: () => void;
}

/** Why the quote blocks the submit, with a retry after a failed call. */
export function QuoteNoticeLine({ notice, text, retryLabel, onRetry }: QuoteNoticeProps): ReactNode {
  if (notice === null) return null;
  return (
    <p className="checkout-notice" role="status">
      {text[notice]}
      {notice === 'quoteFailed' ? (
        <button type="button" className="checkout-retry" onClick={onRetry}>
          {retryLabel}
        </button>
      ) : null}
    </p>
  );
}

/**
 * The submit notices the buyer reads: the total moved or the cart was already ordered (the summary now shows the new
 * quote), too many tries, or no order was placed.
 */
export interface SubmitNoticeLabels {
  readonly totalChanged: string;
  readonly quoteUsed: string;
  readonly throttled: string;
  readonly submitFailed: string;
}

/** Where the last submit stands, and the wait the server asked for after too many tries (seconds, or `null`). */
export interface SubmitOutcome {
  readonly status: SubmitStatus;
  readonly retryAfterSeconds: number | null;
}

export interface SubmitNoticeProps {
  readonly locale: StorefrontLocale;
  readonly labels: SubmitNoticeLabels;
  readonly submit: SubmitOutcome;
}

function submitNoticeText({ locale, labels, submit }: SubmitNoticeProps): string {
  const { status, retryAfterSeconds } = submit;
  switch (status) {
    case 'total_changed':
      return labels.totalChanged;
    case 'quote_used':
      return labels.quoteUsed;
    case 'throttled':
      return retryAfterSeconds === null
        ? labels.throttled
        : formatMessage(locale, 'checkout.throttledFor', { seconds: retryAfterSeconds });
    default:
      return labels.submitFailed;
  }
}

/** Why the last submit placed no order; field errors speak for themselves. */
export function SubmitNoticeLine(props: SubmitNoticeProps): ReactNode {
  const { status } = props.submit;
  if (status === 'idle' || status === 'submitting' || status === 'unavailable') return null;
  return (
    <p className="checkout-notice" role="alert">
      {submitNoticeText(props)}
    </p>
  );
}
