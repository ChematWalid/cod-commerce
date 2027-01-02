import { STOCK_STORES_MAX, type StockProductView, type StockVariantView, vendurePermissionName } from '@cod/shared';
import { STOCK_KEYS, type StockKey } from '../constants';
import { editableFieldsOf } from './edit-form';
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

type HeldKeys = ReadonlySet<string>;

const keysOf = (permissions: readonly string[]): HeldKeys =>
  new Set(Object.values(STOCK_KEYS).filter((key) => permissions.includes(vendurePermissionName(key))));

export const heldByStore = (
  stores: readonly StockStore[],
  channels: readonly HeldChannel[],
): ReadonlyMap<string, HeldKeys> => {
  const granted = new Map(channels.map(({ id, permissions }) => [id, permissions]));
  return new Map(stores.map(({ id, channelId }) => [id, keysOf(granted.get(channelId) ?? [])]));
};

export const storesHolding = (
  key: StockKey,
  stores: readonly StockStore[],
  held: ReadonlyMap<string, HeldKeys>,
): readonly StockStore[] => stores.filter(({ id }) => held.get(id)?.has(key) === true);

export interface StoreReach {
  readonly activeStoreId: string | undefined;
  readonly held: HeldKeys;
  readonly heldElsewhere: ReadonlyMap<string, HeldKeys>;
}

export type StoreOffer = 'here' | 'switch' | null;

export function offerIn(
  storeId: string,
  { activeStoreId, held, heldElsewhere }: StoreReach,
  canAct: (held: HeldKeys) => boolean,
): StoreOffer {
  if (storeId === activeStoreId) return canAct(held) ? 'here' : null;
  const heldThere = heldElsewhere.get(storeId);
  return heldThere !== undefined && canAct(heldThere) ? 'switch' : null;
}

export type ItemDialog = 'adjust' | 'edit' | 'stop' | 'transfer' | 'move-to-option';

type OfferedItem = Pick<StockVariantView, 'places' | 'isRemoved' | 'hasOtherOptions'>;

export function changesOf(
  held: HeldKeys,
  { places, isRemoved, hasOtherOptions }: OfferedItem,
): ReadonlySet<ItemDialog> {
  const offered: (ItemDialog | false)[] = [
    held.has(STOCK_KEYS.adjust) && 'adjust',
    held.has(STOCK_KEYS.adjust) && hasOtherOptions && 'move-to-option',
    held.has(STOCK_KEYS.transfer) && places !== undefined && 'transfer',
    editableFieldsOf(held).size > 0 && 'edit',
    held.has(STOCK_KEYS.stopCounting) && !isRemoved && 'stop',
  ];
  return new Set(offered.filter((change) => change !== false));
}

export const changeOfferOf = (storeId: string, item: OfferedItem, reach: StoreReach): StoreOffer =>
  offerIn(storeId, reach, (held) => changesOf(held, item).size > 0);

export const showsActions = (
  products: readonly Pick<StockProductView, 'storeId' | 'variants'>[],
  reach: StoreReach,
): boolean =>
  products.some(
    ({ storeId, variants }) =>
      storeId === reach.activeStoreId || variants.some((item) => changeOfferOf(storeId, item, reach) !== null),
  );
