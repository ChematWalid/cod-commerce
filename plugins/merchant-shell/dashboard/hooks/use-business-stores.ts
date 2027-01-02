import type { SwitchableStoreView } from '../model/types';
import { useSwitchableStores } from '../queries';
import { useSettledActiveChannel } from './use-settled-active-channel';

const NO_STORES: readonly SwitchableStoreView[] = [];

/** The stores of the open store's business that the caller can reach; none until they are known. */
export function useBusinessStores(): readonly SwitchableStoreView[] {
  const { activeChannelId } = useSettledActiveChannel();
  const stores = useSwitchableStores(activeChannelId).data?.stores ?? NO_STORES;
  const businessId = stores.find(({ channelId }) => channelId === activeChannelId)?.businessId;
  return stores.filter((store) => store.businessId === businessId);
}
