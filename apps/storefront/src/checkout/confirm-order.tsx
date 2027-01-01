import { formatMessage, type StorefrontLocale } from '@cod/shared';
import { type ReactNode, useId } from 'react';

export interface ConfirmOrderProps {
  readonly locale: StorefrontLocale;
  readonly label: string;
  readonly isBusy: boolean;
  readonly isPackChanged: boolean;
}

export function ConfirmOrder({ locale, label, isBusy, isPackChanged }: ConfirmOrderProps): ReactNode {
  const noticeId = useId();
  return (
    <>
      {isPackChanged ? (
        <p id={noticeId} className="checkout-notice">
          {formatMessage(locale, 'pack.changed')}
        </p>
      ) : null}
      <button
        type="submit"
        className="button"
        aria-disabled={isBusy || undefined}
        aria-busy={isBusy}
        aria-describedby={isPackChanged ? noticeId : undefined}
      >
        {label}
      </button>
    </>
  );
}
