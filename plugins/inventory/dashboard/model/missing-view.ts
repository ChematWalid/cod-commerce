import type { MissingUnitsView } from '@cod/shared';
import { STOCK_KEYS } from '../constants';
import { offerIn, type StoreOffer, type StoreReach } from './stock-view';

const DAY_MS = 86_400_000;

export const daysSince = (since: string, now: number = Date.now()): number =>
  Math.max(0, Math.floor((now - Date.parse(since)) / DAY_MS));

type SettledRow = Pick<MissingUnitsView, 'storeId' | 'isStoreArchived' | 'maySettle'>;

export function settleOfferOf({ storeId, isStoreArchived, maySettle }: SettledRow, reach: StoreReach): StoreOffer {
  if (storeId === reach.activeStoreId || isStoreArchived) return maySettle ? 'here' : null;
  return offerIn(storeId, reach, (held) => held.has(STOCK_KEYS.settleMissing));
}

export const showsSettling = (items: readonly SettledRow[], reach: StoreReach): boolean =>
  items.some((item) => settleOfferOf(item, reach) !== null);

export const showsValues = (items: readonly MissingUnitsView[]): boolean =>
  items.some(({ value }) => value !== undefined);
