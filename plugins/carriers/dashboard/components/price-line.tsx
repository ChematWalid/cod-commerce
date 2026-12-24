import type { CarrierAccountDetails } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useLocalFormat } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { type PriceSyncState, priceSyncStateOf } from '../model/account-state';

const MESSAGE_IDS: Readonly<Record<Exclude<PriceSyncState, 'synced'>, string>> = {
  pending: 'carriers.prices-pending',
  never: 'carriers.prices-never',
  unused: 'carriers.prices-unused',
  auth: 'carriers.prices-auth',
  rate_limited: 'carriers.prices-rate-limited',
  unavailable: 'carriers.prices-unavailable',
  no_prices: 'carriers.prices-no-prices',
  unusable: 'carriers.prices-unusable',
};

/** How the last price sync went, and when prices were last written; nothing for a carrier that gives none. */
export function PriceLine({ account }: { readonly account: CarrierAccountDetails }): ReactNode {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  const state = priceSyncStateOf(account);
  if (state === null) return null;
  const syncedAt = account.priceSync?.syncedAt ?? null;
  return (
    <span className="text-muted-foreground grid gap-1 text-xs whitespace-normal">
      {state !== 'synced' && <span>{i18n._(MESSAGE_IDS[state])}</span>}
      {syncedAt !== null && (
        <span>
          {i18n._('carriers.prices-synced', {
            date: formatDate(syncedAt, { dateStyle: 'medium', timeStyle: 'short' }),
          })}
        </span>
      )}
    </span>
  );
}
