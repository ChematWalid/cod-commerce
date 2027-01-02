'use client';

import { formatMessage, type StorefrontLocale } from '@cod/shared';
import { type ReactNode, useId } from 'react';
import { PackLoadFailed } from './pack-load-failed';
import { PackPicker } from './pack-picker';
import type { PackLoad } from './pack-store';
import type { PackPicking } from './use-pack-picks';

export interface PackSectionProps extends PackPicking {
  readonly locale: StorefrontLocale;
  readonly assetBase: string;
  readonly variantId: string | undefined;
  readonly isPack: boolean;
  readonly isPackChanged: boolean;
  readonly load: PackLoad | undefined;
}

export function PackSection(props: PackSectionProps): ReactNode {
  const { locale, assetBase, variantId, isPack, isPackChanged, load, states, pick } = props;
  const titleId = useId();
  const canBePacked = states.length > 0;
  if (!isPack || variantId === undefined) return null;
  return (
    <div className="pack" role="group" aria-labelledby={titleId} tabIndex={-1} data-pack>
      <h2 id={titleId} className="pack-title">
        {formatMessage(locale, 'pack.contents')}
      </h2>
      {load?.status === 'failed' ? <PackLoadFailed locale={locale} variantId={variantId} /> : null}
      {isPackChanged ? (
        <p className="checkout-notice" role="alert">
          {formatMessage(locale, 'pack.changed')}
        </p>
      ) : null}
      {canBePacked ? (
        <PackPicker locale={locale} assetBase={assetBase} states={states} pick={pick} />
      ) : (
        <p className="checkout-notice" role="status">
          {formatMessage(locale, 'checkout.lineProblem.not-available')}
        </p>
      )}
    </div>
  );
}
