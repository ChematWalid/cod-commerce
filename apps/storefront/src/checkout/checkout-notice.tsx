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

/** The submit notices the buyer reads: the total moved (the summary now shows the new one), or no order was placed. */
export interface SubmitNoticeLabels {
  readonly totalChanged: string;
  readonly submitFailed: string;
}

/** Why the last submit placed no order; field errors speak for themselves. */
export function SubmitNoticeLine({ status, labels }: { status: SubmitStatus; labels: SubmitNoticeLabels }): ReactNode {
  if (status === 'idle' || status === 'submitting') return null;
  return (
    <p className="checkout-notice" role="alert">
      {status === 'total_changed' ? labels.totalChanged : labels.submitFailed}
    </p>
  );
}
