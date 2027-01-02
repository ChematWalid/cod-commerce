import type { StoreScope } from './stock-desk.port';

export interface CountedProducts {
  namesOf(store: StoreScope, variantIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
