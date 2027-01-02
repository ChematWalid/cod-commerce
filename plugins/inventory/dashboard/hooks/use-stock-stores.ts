import { useSettledActiveChannel, useSwitchableStores } from '@cod/plugin-merchant-shell/shell-api';
import { useAuth } from '@vendure/dashboard';
import { STOCK_KEYS, type StockKey } from '../constants';
import { choiceAmong, heldByStore, type StockStore, type StoreReach, storesHolding } from '../model/stock-view';
import type { StoresChoice } from '../model/url-state';

export interface StockStores {
  readonly choice: StoresChoice | undefined;
  readonly stores: readonly StockStore[];
  readonly storeIds: string | null;
  readonly heldElsewhere: StoreReach['heldElsewhere'];
  readonly nameOf: (storeId: string) => string | null;
  readonly switchTo: (storeId: string) => void;
}

const NO_STORES: readonly StockStore[] = [];

export function useStockStores(
  activeStoreId: string | undefined,
  asked: StoresChoice | undefined,
  key: StockKey = STOCK_KEYS.view,
): StockStores {
  const { channels = [] } = useAuth();
  const { activeChannelId, setActiveChannel } = useSettledActiveChannel();
  const switchable = useSwitchableStores(activeChannelId).data?.stores ?? NO_STORES;
  const heldElsewhere = heldByStore(switchable, channels);
  const stores = storesHolding(key, switchable, heldElsewhere);
  const choice = choiceAmong(stores, asked);
  const every = stores.length === 0 ? null : stores.map(({ id }) => id).join(',');
  const storeOf = (storeId: string): StockStore | undefined => stores.find(({ id }) => id === storeId);
  return {
    choice,
    stores,
    heldElsewhere,
    storeIds: choice === undefined ? (activeStoreId ?? null) : every,
    nameOf: (storeId) => (choice === undefined ? null : (storeOf(storeId)?.name ?? null)),
    switchTo: (storeId) => {
      const store = storeOf(storeId);
      if (store !== undefined) setActiveChannel(store.channelId);
    },
  };
}
