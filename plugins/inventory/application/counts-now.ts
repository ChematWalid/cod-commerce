import type { TenantScope } from '@cod/shared';
import type { BucketCounts, ItemRef, Shelf, StockItems } from '../domain/ports/movement-recorder.port';

export interface CountedPorts {
  readonly items: Pick<StockItems, 'countsOf'>;
  readonly shelf: Pick<Shelf, 'variantOf'>;
}

/** Null for a variant that is not counted now. */
export async function countsNow(
  { items, shelf }: CountedPorts,
  scope: TenantScope,
  item: ItemRef,
): Promise<BucketCounts | null> {
  const counts = await items.countsOf(scope, item);
  if (counts === null) return null;
  return (await shelf.variantOf(scope, item.variantId))?.isCounted === true ? counts : null;
}
