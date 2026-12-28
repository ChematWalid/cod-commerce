import type { TenantScope } from '@cod/shared';
import type { ItemRef, Shelf, StockItems } from '../domain/ports/movement-recorder.port';

export interface CountedPorts {
  readonly items: Pick<StockItems, 'has'>;
  readonly shelf: Pick<Shelf, 'variantOf'>;
}

export async function isCountedNow(
  { items, shelf }: CountedPorts,
  scope: TenantScope,
  item: ItemRef,
): Promise<boolean> {
  if (!(await items.has(scope, item))) return false;
  return (await shelf.variantOf(scope, item.variantId))?.isCounted ?? false;
}
