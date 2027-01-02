import { type AddStockBatchBody, compareLockIds, FEATURE_KEYS, requireFeature } from '@cod/shared';
import { type PackedProduct, PackNotCountedError, StockItemNotFoundError } from '../domain/errors';
import type { StockCaller, StockDeskPorts, StockRequest, StockVariant } from '../domain/ports/stock-desk.port';
import { lockCountedItem, lockKeptItem } from './counted-item';
import { assertNoOpenShipment } from './open-shipments';
import { isRepeated } from './repeated-request';
import type { GoodsReceived, StockItemWriter } from './stock-item-writer';

const FIRST_COUNT = { reason: 'received' } as const;
const COUNT_AGAIN = { reason: 'stock_count' } as const;

type GoodsCounted = Omit<AddStockBatchBody, 'isAlreadyPaid'> & Partial<Pick<AddStockBatchBody, 'isAlreadyPaid'>>;

export class CountStockService {
  constructor(
    private readonly ports: StockDeskPorts,
    private readonly writer: StockItemWriter,
  ) {}

  async addAll(caller: StockCaller, batch: AddStockBatchBody, request: StockRequest): Promise<void> {
    if (await isRepeated(this.ports, caller, request)) return;
    await this.count(caller, batch);
  }

  async countNew(caller: StockCaller, variantIds: readonly string[]): Promise<void> {
    await this.count(caller, { inventories: variantIds.map((variantId) => ({ variantId, quantity: 0 })) });
  }

  private async count(
    caller: StockCaller,
    { inventories: rows, locationId, isAlreadyPaid = false }: GoodsCounted,
  ): Promise<void> {
    const { shelf, items } = this.ports;
    const variantIds = rows.map(({ variantId }) => variantId);
    await this.lockProducts(caller, await this.countableVariants(caller, variantIds));
    const variants = await this.countableVariants(caller, variantIds);
    const counted = await shelf.lock(caller.scope, variantIds);
    const known = new Map((await items.ofVariants(caller, variantIds)).map((item) => [item.variantId, item]));
    const starting = variantIds.filter((variantId) => !counted.has(variantId) || !known.has(variantId));
    if (starting.length > 0) {
      await requireFeature(FEATURE_KEYS.TrackedItems, caller.scope);
      await assertNoOpenShipment(this.ports, caller, starting);
    }

    const { id: at } = await this.ports.places.openAt(caller, locationId);
    for (const { variantId, ...received } of rows) {
      const goods = { ...received, locationId: at, isAlreadyPaid };
      const variant = variantIn(variants, variantId);
      const item = known.get(variantId);
      if (item !== undefined && counted.has(variantId)) await this.writer.write(caller, { item, variant }, goods);
      else await this.start(caller, variant, { ...goods, ...(item === undefined ? FIRST_COUNT : COUNT_AGAIN) });
    }
  }

  async addTo(caller: StockCaller, itemId: string, goods: GoodsReceived, request: StockRequest): Promise<void> {
    if (await isRepeated(this.ports, caller, request)) return;
    const counted = await lockCountedItem(this.ports, caller, itemId);
    const { id: locationId } = await this.ports.places.openAt(caller, goods.locationId);
    await this.writer.write(caller, counted, { ...goods, locationId });
  }

  async edit(caller: StockCaller, itemId: string, goods: GoodsReceived): Promise<void> {
    await this.writer.write(caller, await lockKeptItem(this.ports, caller, itemId), goods);
  }

  async start(caller: StockCaller, variant: StockVariant, goods: GoodsReceived): Promise<void> {
    await this.ports.shelf.startCounting(caller.scope, variant.variantId);
    const item = await this.ports.items.startCounting(caller, variant);
    await this.writer.write(caller, { item, variant }, { ...goods, countsEveryLocation: true });
    await this.ports.storefront.changed(caller.scope, caller.storeId, variant.productId);
  }

  private async countableVariants(
    caller: StockCaller,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, StockVariant>> {
    const variants = await this.ports.products.variantsOf(caller, variantIds);
    if (variants.size < variantIds.length) throw new StockItemNotFoundError();
    const packs = new Set([...variants.values()].filter(({ isPack }) => isPack).map(({ productId }) => productId));
    if (packs.size > 0) throw new PackNotCountedError(await this.productsIn(caller, packs));
    return variants;
  }

  private async productsIn(caller: StockCaller, packs: ReadonlySet<string>): Promise<readonly PackedProduct[]> {
    const named = new Map<string, PackedProduct>();
    for (const packId of packs) {
      for (const product of await this.ports.products.productsInPack(caller, packId)) {
        named.set(product.productId, product);
      }
    }
    return [...named.values()];
  }

  async lockProducts(caller: StockCaller, variants: ReadonlyMap<string, StockVariant>): Promise<void> {
    const productIds = new Set([...variants.values()].map(({ productId }) => productId));
    for (const productId of [...productIds].sort(compareLockIds)) {
      await this.ports.products.lockIfThere(caller, productId);
    }
  }
}

function variantIn(variants: ReadonlyMap<string, StockVariant>, variantId: string): StockVariant {
  const variant = variants.get(variantId);
  if (variant === undefined) throw new StockItemNotFoundError();
  return variant;
}
