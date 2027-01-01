import { useSettledActiveChannel, useSwitchableStores } from '@cod/plugin-merchant-shell/shell-api';
import type { PermissionKey } from '@cod/shared';
import { useAuth } from '@vendure/dashboard';
import { STOCK_KEYS } from '../constants';
import { choiceAmong, type StockStore, storesHolding } from '../model/stock-view';
import type { StoresChoice } from '../model/url-state';

export interface StockStores {
  readonly choice: StoresChoice | undefined;
  readonly stores: readonly StockStore[];
  readonly storeIds: string | null;
  readonly nameOf: (storeId: string) => string | null;
  readonly switchTo: (storeId: string) => void;
}

const NO_STORES: readonly StockStore[] = [];

export function useStockStores(
  activeStoreId: string | undefined,
  asked: StoresChoice | undefined,
  key: PermissionKey = STOCK_KEYS.view,
): StockStores {
  const { channels = [] } = useAuth();
  const { activeChannelId, setActiveChannel } = useSettledActiveChannel();
  const switchable = useSwitchableStores(activeChannelId).data?.stores ?? NO_STORES;
  const stores = storesHolding(key, switchable, channels);
  const choice = choiceAmong(stores, asked);
  const every = stores.length === 0 ? null : stores.map(({ id }) => id).join(',');
  const storeOf = (storeId: string): StockStore | undefined => stores.find(({ id }) => id === storeId);
  return {
    choice,
    stores,
    storeIds: choice === undefined ? (activeStoreId ?? null) : every,
    nameOf: (storeId) => (choice === undefined ? null : (storeOf(storeId)?.name ?? null)),
    switchTo: (storeId) => {
      const store = storeOf(storeId);
      if (store !== undefined) setActiveChannel(store.channelId);
    },
  };
}
