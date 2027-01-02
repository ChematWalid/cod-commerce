import { StockItemNotFoundError } from '../domain/errors';
import { OptionRemovedError } from '../domain/option-errors';
import type { KeptVariant, StockCaller, StockDeskPorts } from '../domain/ports/stock-desk.port';
import type { CountedItem } from './stock-item-writer';

export interface KeptItem extends CountedItem {
  readonly variant: KeptVariant;
}

type ItemPorts = Pick<StockDeskPorts, 'items' | 'products' | 'shelf'>;

export async function lockKeptItems(
  { items, products, shelf }: ItemPorts,
  caller: StockCaller,
  variantIds: readonly string[],
): Promise<ReadonlyMap<string, KeptItem>> {
  const counted = await shelf.lock(caller.scope, variantIds);
  const variants = await products.keptVariantsOf(caller, variantIds);
  return new Map(
    (await items.ofVariants(caller, variantIds)).flatMap((item) => {
      const variant = variants.get(item.variantId);
      return variant === undefined || !counted.has(item.variantId)
        ? []
        : [[item.variantId, { item, variant }] as const];
    }),
  );
}

export async function lockKeptItem(ports: ItemPorts, caller: StockCaller, itemId: string): Promise<KeptItem> {
  const variantId = await variantOf(ports, caller, itemId);
  const item = (await lockKeptItems(ports, caller, [variantId])).get(variantId);
  if (item === undefined) throw new StockItemNotFoundError();
  return item;
}

export async function lockCountedItem(ports: ItemPorts, caller: StockCaller, itemId: string): Promise<KeptItem> {
  const counted = await lockKeptItem(ports, caller, itemId);
  if (counted.variant.isRemoved) throw new OptionRemovedError();
  return counted;
}

export async function variantOf({ items }: Pick<ItemPorts, 'items'>, caller: StockCaller, itemId: string) {
  const named = await items.findById(caller, itemId);
  if (named === null) throw new StockItemNotFoundError();
  return named.variantId;
}
