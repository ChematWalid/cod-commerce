import { inOrderLockOrder, type TenantScope } from '@cod/shared';
import type { GoodsOut } from '../domain/goods-out';
import type { DamagedGoods, ItemRef, MovementDraft, StockItems } from '../domain/ports/movement-recorder.port';
import type { GoodsBook, OrderStockLocks } from '../domain/ports/order-stock.port';
import type { StoreScope } from '../domain/ports/stock-desk.port';
import type { GoodsBack, GoodsBackBook } from '../domain/ports/return-stock.port';
import { isPlaced, netPerPlace } from '../domain/locations/placed-units';
import { type MovementAt, movementsAt, type ShelfPart } from '../domain/locations/shelf-parts';
import type { Movement } from '../domain/movement-types';
import { lossUndoneBy, movementsOfReversal, type Reversal } from '../domain/return-reversal';
import { type CountedPorts, countsNow } from './counts-now';
import type { ShelfPlacer } from './locations/shelf-placer.service';
import type { HeardOrder } from './order-stock-sync.service';
import type { PackagingFollower } from './packaging/packaging-follower.service';

export interface ReversedReturn extends HeardOrder {
  readonly returnId: string;
  readonly endId: string | null;
}

export interface ReverseReturnPorts extends CountedPorts {
  readonly orders: {
    sync(scope: TenantScope, order: HeardOrder, returnedVariantIds: readonly string[]): Promise<void>;
  };
  readonly locks: OrderStockLocks;
  readonly goods: Pick<GoodsBook, 'movesOf' | 'outOf'>;
  readonly back: Pick<GoodsBackBook, 'ofOrder' | 'reverse'>;
  readonly items: CountedPorts['items'] &
    Pick<StockItems, 'mended'> & { damagedOf(scope: TenantScope, item: ItemRef): Promise<DamagedGoods> };
  readonly placer: Pick<ShelfPlacer, 'give' | 'take'>;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
  readonly packaging: Pick<PackagingFollower, 'lockAll'>;
}

export class ReverseReturnService {
  constructor(private readonly ports: ReverseReturnPorts) {}

  async apply(scope: TenantScope, reversals: readonly ReversedReturn[]): Promise<void> {
    await this.lockAll(scope, reversals);
    for (const reversed of reversals) await this.reverse(scope, reversed);
  }

  private async lockAll(scope: TenantScope, reversals: readonly ReversedReturn[]): Promise<void> {
    const { locks, goods } = this.ports;
    await inOrderLockOrder({
      orderRows: async () => {
        for (const reversed of reversals) await locks.order(scope, reversed);
      },
      parcelRows: async () => {
        for (const reversed of reversals) await locks.dispatchedParcel(scope, reversed);
      },
      stock: async () => {
        const variantIds: string[] = [];
        for (const reversed of reversals) {
          const moves = [...(await goods.movesOf(scope, reversed)), ...(await this.movedBy(scope, reversed))];
          variantIds.push(...moves.map(({ variantId }) => variantId));
        }
        await locks.stock(scope, variantIds);
        await this.ports.packaging.lockAll(scope, reversals);
      },
    });
  }

  private async movedBy(scope: TenantScope, reversed: ReversedReturn): Promise<readonly GoodsBack[]> {
    return (await this.ports.back.ofOrder(scope, reversed)).filter(({ returnId }) => returnId === reversed.returnId);
  }

  private async reverse(scope: TenantScope, reversed: ReversedReturn): Promise<void> {
    const { orders, locks, goods, back } = this.ports;
    const { returnId, storeId, at } = reversed;
    const { names } = await locks.order(scope, reversed);
    const moved = await this.movedBy(scope, reversed);
    const variantIds = moved.map(({ variantId }) => variantId);
    await orders.sync(scope, reversed, variantIds);
    await back.reverse(scope, reversed, returnId, at);
    const sent = await goods.outOf(scope, reversed);
    const skus = await locks.stock(scope, variantIds);
    for (const row of moved) {
      const { variantId } = row;
      const sku = skus.get(variantId) ?? '';
      const item = { storeId, variantId, name: names.get(variantId) ?? sku, sku };
      await this.moveStock(scope, reversed, { item, row, sent: sent.get(variantId) });
    }
    await orders.sync(scope, reversed, variantIds);
  }

  private async moveStock(
    scope: TenantScope,
    { codOrderId, storeId, returnId, endId }: ReversedReturn,
    { item, row, sent }: { readonly item: ItemRef; readonly row: GoodsBack; readonly sent: GoodsOut | undefined },
  ): Promise<void> {
    const onStock = await this.stockUndone({ scope, storeId }, item, row);
    const lossUndone = lossUndoneBy(row).flatMap((movement) => movementsAt(movement, []));
    for (const { movement, at } of [...onStock, ...lossUndone]) {
      await this.ports.movements.record(scope, {
        ...movement,
        item,
        unitCost: sent?.unitCost ?? null,
        links: { codOrderId, parcelId: sent?.parcelId ?? null, returnId, endId, ...at },
        actorId: null,
      });
    }
  }

  private async stockUndone(store: StoreScope, item: ItemRef, row: GoodsBack): Promise<readonly MovementAt[]> {
    const { scope } = store;
    const counts = await countsNow(this.ports, scope, item);
    if (counts === null) return [];
    const damaged = await this.ports.items.damagedOf(scope, item);
    const reversal = movementsOfReversal(row, { ...damaged, counts });
    for (const { locationId, units } of reversal.mendedTaken) {
      await this.ports.items.mended(scope, item, { locationId, units: -units });
    }
    const placed: MovementAt[] = [];
    for (const movement of reversal.movements) {
      const parts = await this.partsOf(store, movement, { variantId: item.variantId, ...reversal });
      placed.push(...movementsAt(movement, parts));
    }
    return placed;
  }

  private async partsOf(
    store: StoreScope,
    { bucket, direction, quantity }: Movement,
    { variantId, backOnShelf, offShelf }: Pick<Reversal, 'backOnShelf' | 'offShelf'> & Pick<ItemRef, 'variantId'>,
  ): Promise<readonly ShelfPart[]> {
    if (bucket !== 'shelf' || quantity === 0) return [];
    if (direction === 'in') return this.ports.placer.give(store, backOnShelf);
    return this.ports.placer.take(store, { variantId, units: quantity, from: netPerPlace(offShelf.filter(isPlaced)) });
  }
}
