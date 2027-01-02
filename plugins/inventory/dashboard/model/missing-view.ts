import type { MissingUnitsView } from '@cod/shared';
import { STOCK_KEYS } from '../constants';
import { offerIn, type StoreOffer, type StoreReach } from './stock-view';

const DAY_MS = 86_400_000;

export const daysSince = (since: string, now: number = Date.now()): number =>
  Math.max(0, Math.floor((now - Date.parse(since)) / DAY_MS));

export const settleOfferOf = ({ storeId }: Pick<MissingUnitsView, 'storeId'>, reach: StoreReach): StoreOffer =>
  offerIn(storeId, reach, (held) => held.has(STOCK_KEYS.settleMissing));

export const showsSettling = (items: readonly Pick<MissingUnitsView, 'storeId'>[], reach: StoreReach): boolean =>
  items.some((item) => settleOfferOf(item, reach) !== null);

export const showsValues = (items: readonly MissingUnitsView[]): boolean =>
  items.some(({ value }) => value !== undefined);
