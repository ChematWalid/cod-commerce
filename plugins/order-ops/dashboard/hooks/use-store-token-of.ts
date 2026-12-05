import { type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import { useQuery } from '@tanstack/react-query';
import { api, useAuth } from '@vendure/dashboard';
import { STORE_CHANNELS_QUERY_KEY } from '../constants';

const STORES_QUERY = 'query OrderOpsStoreChannels { switchableStores { stores { id channelId } } }';

interface StoreChannelDto {
  readonly id: string;
  readonly channelId: string;
}

/**
 * Which channel token acts for a store: the list can hold orders of every store the caller reaches, and the
 * permission guard checks the channel the request names, so an action on an order goes with that order's store token.
 * `null` while the stores load or for a store the session holds no channel for.
 */
export function useStoreTokenOf(scope: StoreScope | null): (storeId: string) => string | null {
  const { channels } = useAuth();
  const stores = useQuery(
    storeQuery(
      STORE_CHANNELS_QUERY_KEY,
      scope,
      async () =>
        (await api.query<{ readonly switchableStores: { readonly stores: readonly StoreChannelDto[] } }>(STORES_QUERY))
          .switchableStores.stores,
    ),
  );
  return (storeId) => {
    const channelId = stores.data?.find((store) => store.id === storeId)?.channelId;
    return channels?.find((channel) => channel.id === channelId)?.token ?? null;
  };
}
