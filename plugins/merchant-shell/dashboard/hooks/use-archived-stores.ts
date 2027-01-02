import { STORE_VIEW_PERMISSION } from '../constants';
import type { NamedStoreView, StoreScope } from '../model/types';
import { useStoresEverOpened } from '../queries';
import { useHeldPermissions } from '../store-bound/use-held-permissions';
import { useSettledActiveChannel } from './use-settled-active-channel';

const NO_STORES: readonly NamedStoreView[] = [];

/** The archived stores of the open store's business, for who may see its stores; none for others and until they are known. */
export function useArchivedStores(scope: StoreScope | null): readonly NamedStoreView[] {
  const { activeChannelId } = useSettledActiveChannel();
  const maySeeStores = useHeldPermissions(scope).has(STORE_VIEW_PERMISSION);
  const stores = useStoresEverOpened(activeChannelId, maySeeStores).data ?? NO_STORES;
  return stores.filter(({ status }) => status === 'archived');
}
