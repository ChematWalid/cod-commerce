import {
  type PermissionKey,
  STOCK_STORES_MAX,
  type StockProductView,
  type StockVariantView,
  vendurePermissionName,
} from '@cod/shared';
import type { StoresChoice } from './url-state';

export type StockFlag = 'out' | 'low';

export function flagOf({ isOut, isLow }: Pick<StockVariantView, 'isOut' | 'isLow'>): StockFlag | null {
  if (isOut) return 'out';
  return isLow ? 'low' : null;
}

export interface UnitSums {
  readonly onHand: number;
  readonly sellable: number;
  readonly atCarrier: number;
  readonly damaged: number;
}

const NO_UNITS: UnitSums = { onHand: 0, sellable: 0, atCarrier: 0, damaged: 0 };

export const sumsOf = ({ variants }: Pick<StockProductView, 'variants'>): UnitSums =>
  variants.reduce<UnitSums>(
    (sums, { onHand = 0, sellable = 0, atCarrier, damaged = 0 }) => ({
      onHand: sums.onHand + onHand,
      sellable: sums.sellable + sellable,
      atCarrier: sums.atCarrier + atCarrier,
      damaged: sums.damaged + damaged,
    }),
    NO_UNITS,
  );

export const showsPrices = (products: readonly StockProductView[]): boolean =>
  products.some(({ variants }) => variants.some(({ price }) => price !== undefined));

export const itemNowOf = (
  products: readonly Pick<StockProductView, 'variants'>[],
  opened: StockVariantView,
): StockVariantView => products.flatMap(({ variants }) => variants).find(({ id }) => id === opened.id) ?? opened;

export interface OpenSizes {
  readonly byDefault: boolean;
  readonly toggled: ReadonlySet<string>;
}

export const isOpen = ({ byDefault, toggled }: OpenSizes, productId: string): boolean =>
  toggled.has(productId) !== byDefault;

export function withToggled({ byDefault, toggled }: OpenSizes, productId: string): OpenSizes {
  const next = new Set(toggled);
  if (!next.delete(productId)) next.add(productId);
  return { byDefault, toggled: next };
}

export interface StockStore {
  readonly id: string;
  readonly name: string;
  readonly channelId: string;
}

export const choiceAmong = (
  stores: readonly StockStore[],
  choice: StoresChoice | undefined,
): StoresChoice | undefined => (stores.length > STOCK_STORES_MAX ? undefined : choice);

export const offersAllStores = (choice: StoresChoice | undefined, storeCount: number): boolean =>
  choice !== undefined || storeCount > 1;

interface HeldChannel {
  readonly id: string;
  readonly permissions: readonly string[];
}

export function storesHolding(
  key: PermissionKey,
  stores: readonly StockStore[],
  channels: readonly HeldChannel[],
): readonly StockStore[] {
  const permission = vendurePermissionName(key);
  const holding = new Set(channels.filter(({ permissions }) => permissions.includes(permission)).map(({ id }) => id));
  return stores.filter(({ channelId }) => holding.has(channelId));
}
