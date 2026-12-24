import type { CarrierPriceProblem, CarrierPriceSyncView } from '@cod/shared';
import { z } from 'zod';
import settingsData from '../data/price-sync.json';
import { MS_PER_SECOND } from './constants';
import type { CarrierAccountRecord } from './ports/account-store.port';

const positive = z.number().int().positive();

/** `data/price-sync.json`, checked when the module loads; a bad edit stops the boot. */
const settings = z
  .strictObject({
    refreshSeconds: positive,
    retrySeconds: positive,
    claimSeconds: positive,
    runSeconds: positive,
    runAccounts: positive,
  })
  .parse(settingsData);

/** How often the prices of a connected account are read again. */
export const PRICE_REFRESH_MS = settings.refreshSeconds * MS_PER_SECOND;
/** When a sync that got no usable answer is tried again. */
export const PRICE_RETRY_MS = settings.retrySeconds * MS_PER_SECOND;
/** How long one run keeps an account to itself; past it, a run that died is made up for. */
export const PRICE_CLAIM_MS = settings.claimSeconds * MS_PER_SECOND;
/** How long one run of the task goes on starting accounts, and the most it looks at. */
export const PRICE_RUN_MS = settings.runSeconds * MS_PER_SECOND;
export const PRICE_RUN_ACCOUNTS = settings.runAccounts;

/** What one sync of an account came to; `retryAfterSeconds` is the carrier's own delay. */
export type PriceSyncOutcome =
  | { readonly result: 'synced' | Exclude<CarrierPriceProblem, 'rate_limited' | 'unavailable'> }
  /** `isUnchecked`: it is the sign-in that could not be checked, and no price was asked for. */
  | { readonly result: 'unavailable'; readonly isUnchecked?: boolean }
  | { readonly result: 'rate_limited'; readonly retryAfterSeconds: number };

/**
 * When the account is looked at next; null waits for someone to act: new credentials, or a fee group that names it.
 */
export function nextPriceSyncAt(outcome: PriceSyncOutcome, now: Date): Date | null {
  const after = (ms: number): Date => new Date(now.getTime() + ms);
  switch (outcome.result) {
    case 'auth':
    case 'unused':
      return null;
    case 'rate_limited':
      return after(outcome.retryAfterSeconds * MS_PER_SECOND);
    case 'unavailable':
      // A sign-in that may be wrong, tried every few minutes, could get the account locked.
      return after(outcome.isUnchecked === true ? PRICE_REFRESH_MS : PRICE_RETRY_MS);
    default:
      return after(PRICE_REFRESH_MS);
  }
}

/** The sync as the account's view shows it; the daily refresh ahead does not count as pending. */
export function priceSyncViewOf({
  pricesDueAt: due,
  pricesSyncedAt: synced,
  pricesProblem: problem,
  credentialsUnchecked,
}: Pick<
  CarrierAccountRecord,
  'pricesDueAt' | 'pricesSyncedAt' | 'pricesProblem' | 'credentialsUnchecked'
>): CarrierPriceSyncView {
  const isRetried =
    problem === null || problem === 'rate_limited' || (problem === 'unavailable' && !credentialsUnchecked);
  const isDaily = synced !== null && due !== null && due.getTime() >= synced.getTime() + PRICE_REFRESH_MS;
  return { syncedAt: synced?.toISOString() ?? null, problem, pending: due !== null && isRetried && !isDaily };
}
