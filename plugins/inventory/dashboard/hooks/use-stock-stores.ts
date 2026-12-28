import { useSettledActiveChannel, useSwitchableStores } from '@cod/plugin-merchant-shell/shell-api';
import { useAuth } from '@vendure/dashboard';
import { STOCK_KEYS } from '../constants';
import { type StockStore, storesHolding } from '../model/stock-view';
import type { StoresChoice } from '../model/url-state';

export interface StockStores {
  readonly stores: readonly StockStore[];
  readonly storeIds: string | null;
  readonly nameOf: (storeId: string) => string | null;
  readonly switchTo: (storeId: string) => void;
}

const NO_STORES: readonly StockStore[] = [];

export function useStockStores(activeStoreId: string | undefined, choice: StoresChoice | undefined): StockStores {
  const { channels = [] } = useAuth();
  const { activeChannelId, setActiveChannel } = useSettledActiveChannel();
  const switchable = useSwitchableStores(activeChannelId).data?.stores ?? NO_STORES;
  const stores = storesHolding(STOCK_KEYS.view, switchable, channels);
  const every = stores.length === 0 ? null : stores.map(({ id }) => id).join(',');
  const storeOf = (storeId: string): StockStore | undefined => stores.find(({ id }) => id === storeId);
  return {
    stores,
    storeIds: choice === undefined ? (activeStoreId ?? null) : every,
    nameOf: (storeId) => (choice === undefined ? null : (storeOf(storeId)?.name ?? null)),
    switchTo: (storeId) => {
      const store = storeOf(storeId);
      if (store !== undefined) setActiveChannel(store.channelId);
    },
  };
}
