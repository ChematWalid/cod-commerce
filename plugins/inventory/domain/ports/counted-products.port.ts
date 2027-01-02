import type { StoreScope } from './stock-desk.port';

export interface CountedProducts {
  namesOfExisting(store: StoreScope, variantIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
