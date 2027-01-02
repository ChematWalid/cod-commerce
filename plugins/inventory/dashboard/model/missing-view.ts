import type { MissingUnitsView } from '@cod/shared';

const DAY_MS = 86_400_000;

export const daysSince = (since: string, now: number = Date.now()): number =>
  Math.max(0, Math.floor((now - Date.parse(since)) / DAY_MS));

export interface SettleReach {
  readonly activeStoreId: string | undefined;
  readonly settleStoreIds: ReadonlySet<string>;
}

export type SettleOffer = 'settle' | 'switch' | null;

export function settleOfferOf(
  { storeId, isStoreArchived, maySettle }: Pick<MissingUnitsView, 'storeId' | 'isStoreArchived' | 'maySettle'>,
  { activeStoreId, settleStoreIds }: SettleReach,
): SettleOffer {
  if (storeId === activeStoreId || isStoreArchived) return maySettle ? 'settle' : null;
  return settleStoreIds.has(storeId) ? 'switch' : null;
}

export const showsValues = (items: readonly MissingUnitsView[]): boolean =>
  items.some(({ value }) => value !== undefined);
