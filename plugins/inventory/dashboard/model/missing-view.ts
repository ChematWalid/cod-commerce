import type { MissingUnitsView } from '@cod/shared';

const DAY_MS = 86_400_000;

export const daysSince = (since: string, now: number = Date.now()): number =>
  Math.max(0, Math.floor((now - Date.parse(since)) / DAY_MS));

export interface SettleReach {
  readonly activeStoreId: string | undefined;
  readonly settlesHere: boolean;
  readonly settleStoreIds: ReadonlySet<string>;
}

export type SettleOffer = 'settle' | 'switch' | null;

export function settleOfferOf(
  { storeId }: Pick<MissingUnitsView, 'storeId'>,
  { activeStoreId, settlesHere, settleStoreIds }: SettleReach,
): SettleOffer {
  if (storeId === activeStoreId) return settlesHere ? 'settle' : null;
  return settleStoreIds.has(storeId) ? 'switch' : null;
}

export const showsValues = (items: readonly MissingUnitsView[]): boolean =>
  items.some(({ value }) => value !== undefined);
