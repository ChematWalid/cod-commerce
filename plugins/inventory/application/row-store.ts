import type { RowStoreView } from '@cod/shared';
import type { PastStores } from '../domain/ports/past-stores.port';

export const rowStoreOf = (storeId: string, { storeNames, archivedStoreIds }: PastStores): RowStoreView => ({
  storeId,
  storeName: storeNames.get(storeId) ?? '',
  isStoreArchived: archivedStoreIds.has(storeId),
});
