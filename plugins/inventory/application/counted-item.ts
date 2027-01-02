import { StockItemNotFoundError } from '../domain/errors';
import { OptionRemovedError } from '../domain/option-errors';
import type { KeptVariant, StockCaller, StockDeskPorts } from '../domain/ports/stock-desk.port';
import type { CountedItem } from './stock-item-writer';

export interface KeptItem extends CountedItem {
  readonly variant: KeptVariant;
}

export async function lockKeptItem(
  { items, products, shelf }: StockDeskPorts,
  caller: StockCaller,
  itemId: string,
): Promise<KeptItem> {
  const named = await items.findById(caller, itemId);
  if (named === null) throw new StockItemNotFoundError();
  const { variantId } = named;
  const counted = await shelf.lock(caller.scope, [variantId]);
  const item = await items.findById(caller, itemId);
  const variant = (await products.keptVariantsOf(caller, [variantId])).get(variantId);
  if (item === null || variant === undefined || !counted.has(variantId)) throw new StockItemNotFoundError();
  return { item, variant };
}

export async function lockCountedItem(ports: StockDeskPorts, caller: StockCaller, itemId: string): Promise<KeptItem> {
  const counted = await lockKeptItem(ports, caller, itemId);
  if (counted.variant.isRemoved) throw new OptionRemovedError();
  return counted;
}
