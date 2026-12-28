import { inOrderLockOrder, type TenantScope } from '@cod/shared';
import { type DispatchedParcel, type GoodsMove, type GoodsOut, goodsOutAfter } from '../domain/goods-out';
import type { MovementDraft } from '../domain/ports/movement-recorder.port';
import type { GoodsBook, OrderStockLocks, StockedOrder } from '../domain/ports/order-stock.port';

export interface OrderStockPorts {
  readonly locks: OrderStockLocks;
  readonly goods: GoodsBook;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
}

export interface HeardOrder extends StockedOrder {
  readonly at: Date;
}

interface LockedOrder {
  readonly order: StockedOrder;
  readonly names: ReadonlyMap<string, string | null>;
  readonly parcel: DispatchedParcel | null;
}

const variantIdsOf = (moves: readonly GoodsMove[]): string[] => [...new Set(moves.map(({ variantId }) => variantId))];

export class OrderStockSync {
  constructor(private readonly ports: OrderStockPorts) {}

  async sync(scope: TenantScope, order: StockedOrder, returnedVariantIds: readonly string[] = []): Promise<void> {
    const { locks } = this.ports;
    let names: LockedOrder['names'] = new Map();
    let parcel: LockedOrder['parcel'] = null;
    await inOrderLockOrder({
      orderRows: async () => {
        names = await locks.order(scope, order);
      },
      parcelRows: async () => {
        parcel = await locks.dispatchedParcel(scope, order);
      },
      stock: () => this.follow(scope, { order, names, parcel }, returnedVariantIds),
    });
  }

  private async follow(
    scope: TenantScope,
    { order, names, parcel }: LockedOrder,
    returnedVariantIds: readonly string[],
  ): Promise<void> {
    const { locks, goods } = this.ports;
    const soldVariantIds = variantIdsOf(await goods.movesOf(scope, order));
    const skus = await locks.stock(scope, [...soldVariantIds, ...returnedVariantIds]);
    const moves = await goods.movesOf(scope, order);
    const known = await goods.outOf(scope, order);
    for (const [variantId, sku] of skus) {
      const before = known.get(variantId);
      const ofVariant = moves.filter((move) => move.variantId === variantId);
      const after = goodsOutAfter(before, ofVariant, parcel);
      if (before === undefined && after.outQty === 0 && after.journalledNet === 0) continue;
      await goods[before === undefined ? 'start' : 'change'](scope, order, variantId, after);
      const item = { storeId: order.storeId, variantId, name: names.get(variantId) ?? sku, sku };
      await this.journal(scope, order, { item, after, left: after.journalledNet - (before?.journalledNet ?? 0) });
    }
  }

  private async journal(
    scope: TenantScope,
    { codOrderId }: StockedOrder,
    { item, after, left }: { item: MovementDraft['item']; after: GoodsOut; left: number },
  ): Promise<void> {
    if (left === 0) return;
    await this.ports.movements.record(scope, {
      item,
      bucket: 'shelf',
      ...(left > 0
        ? { direction: 'out', reason: 'order_dispatched' }
        : { direction: 'in', reason: 'dispatch_cancelled' }),
      quantity: Math.abs(left),
      unitCost: after.unitCost,
      links: { codOrderId, parcelId: after.parcelId },
      actorId: null,
    });
  }
}
