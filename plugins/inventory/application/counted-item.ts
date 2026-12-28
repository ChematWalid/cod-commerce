import { StockItemNotFoundError } from '../domain/errors';
import type { StockCaller, StockDeskPorts } from '../domain/ports/stock-desk.port';
import type { CountedItem } from './stock-item-writer';

export async function lockCountedItem(
  { items, products, shelf }: StockDeskPorts,
  caller: StockCaller,
  itemId: string,
): Promise<CountedItem> {
  const named = await items.findById(caller, itemId);
  if (named === null) throw new StockItemNotFoundError();
  const { variantId } = named;
  const variant = (await products.variantsOf(caller, [variantId])).get(variantId);
  if (variant === undefined) throw new StockItemNotFoundError();
  const counted = await shelf.lock(caller.scope, [variantId]);
  const item = await items.findById(caller, itemId);
  if (item === null || !counted.has(variantId)) throw new StockItemNotFoundError();
  return { item, variant };
}
