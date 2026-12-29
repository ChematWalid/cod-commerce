'use client';

import { formatMessage, type StorefrontLocale } from '@cod/shared';
import type { ReactNode } from 'react';
import { reloadPack } from './pack-store';

export interface PackLoadFailedProps {
  readonly locale: StorefrontLocale;
  readonly variantId: string;
}

export function PackLoadFailed({ locale, variantId }: PackLoadFailedProps): ReactNode {
  return (
    <p className="checkout-notice" role="alert">
      {formatMessage(locale, 'pack.loadFailed')}
      <button
        type="button"
        className="checkout-retry"
        onClick={() => {
          reloadPack(variantId);
        }}
      >
        {formatMessage(locale, 'checkout.retry')}
      </button>
    </p>
  );
}
