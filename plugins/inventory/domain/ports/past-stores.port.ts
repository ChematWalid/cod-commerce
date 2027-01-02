/** What a list of the past says of the stores of its rows, archived ones too. */
export interface PastStores {
  readonly storeNames: ReadonlyMap<string, string>;
  readonly archivedStoreIds: ReadonlySet<string>;
  readonly changeableStoreIds: ReadonlySet<string>;
}
