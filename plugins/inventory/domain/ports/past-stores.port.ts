export interface PastStores {
  readonly storeNames: ReadonlyMap<string, string>;
  readonly archivedStoreIds: ReadonlySet<string>;
  readonly changeableStoreIds: ReadonlySet<string>;
}
