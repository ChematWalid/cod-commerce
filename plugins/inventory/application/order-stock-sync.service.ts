import { inOrderLockOrder, type TenantScope } from '@cod/shared';
import { type DispatchedParcel, type GoodsMove, type GoodsOut, goodsOutAfter } from '../domain/goods-out';
import { type LostGoods, lostGoodsOf, movementsOfLoss, NOTHING_LOST } from '../domain/lost-goods';
import type { MovementDraft } from '../domain/ports/movement-recorder.port';
import type { GoodsBook, LockedOrderRow, OrderStockLocks, StockedOrder } from '../domain/ports/order-stock.port';
import type { GoodsBack, GoodsBackBook } from '../domain/ports/return-stock.port';
import { type CountedPorts, isCountedNow } from './is-counted-now';

export interface OrderStockPorts extends CountedPorts {
  readonly locks: OrderStockLocks;
  readonly goods: GoodsBook;
  readonly back: Pick<GoodsBackBook, 'ofOrder'>;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
}

export interface HeardOrder extends StockedOrder {
  readonly at: Date;
}

interface LockedOrder {
  readonly order: StockedOrder;
  readonly row: LockedOrderRow;
  readonly parcel: DispatchedParcel | null;
}

interface FollowedGoods {
  readonly item: MovementDraft['item'];
  readonly before: GoodsOut | undefined;
  readonly after: GoodsOut;
}

const wasNeverOut = ({ outQty, journalledNet, journalledLost, journalledLostFromShelf }: GoodsOut): boolean =>
  [outQty, journalledNet, journalledLost, journalledLostFromShelf].every((units) => units === 0);

const variantIdsOf = (moves: readonly GoodsMove[]): string[] => [...new Set(moves.map(({ variantId }) => variantId))];

export class OrderStockSync {
  constructor(private readonly ports: OrderStockPorts) {}

  async sync(scope: TenantScope, order: StockedOrder, returnedVariantIds: readonly string[] = []): Promise<void> {
    const { locks } = this.ports;
    let row: LockedOrderRow = { names: new Map(), isLost: false };
    let parcel: LockedOrder['parcel'] = null;
    await inOrderLockOrder({
      orderRows: async () => {
        row = await locks.order(scope, order);
      },
      parcelRows: async () => {
        parcel = await locks.dispatchedParcel(scope, order);
      },
      stock: () => this.follow(scope, { order, row, parcel }, returnedVariantIds),
    });
  }

  private async follow(scope: TenantScope, locked: LockedOrder, returnedVariantIds: readonly string[]): Promise<void> {
    const { locks, goods, back } = this.ports;
    const { order, row, parcel } = locked;
    const soldVariantIds = variantIdsOf(await goods.movesOf(scope, order));
    const skus = await locks.stock(scope, [...soldVariantIds, ...returnedVariantIds]);
    const moves = await goods.movesOf(scope, order);
    const known = await goods.outOf(scope, order);
    const returned = await back.ofOrder(scope, order);
    for (const [variantId, sku] of skus) {
      const before = known.get(variantId);
      const ofVariant = moves.filter((move) => move.variantId === variantId);
      const sent = goodsOutAfter(before, ofVariant, parcel);
      const ofReturns = returned.filter((goodsBack) => goodsBack.variantId === variantId);
      const after = { ...sent, ...this.lostOf(locked, sent, ofVariant, ofReturns) };
      if (before === undefined && wasNeverOut(after)) continue;
      await goods[before === undefined ? 'start' : 'change'](scope, order, variantId, after);
      const item = { storeId: order.storeId, variantId, name: row.names.get(variantId) ?? sku, sku };
      await this.journalSale(scope, order, { item, before, after });
      await this.journalLoss(scope, order, { item, before, after });
    }
  }

  private lostOf(
    { row, parcel }: LockedOrder,
    sent: GoodsOut,
    moves: readonly GoodsMove[],
    back: readonly GoodsBack[],
  ): LostGoods {
    return row.isLost && parcel !== null ? lostGoodsOf(sent, { moves, back, parcel }) : NOTHING_LOST;
  }

  private async journalSale(
    scope: TenantScope,
    { codOrderId }: StockedOrder,
    { item, before, after }: FollowedGoods,
  ): Promise<void> {
    const left = after.journalledNet - (before?.journalledNet ?? 0);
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

  private async journalLoss(
    scope: TenantScope,
    { codOrderId }: StockedOrder,
    { item, before, after }: FollowedGoods,
  ): Promise<void> {
    const movements = movementsOfLoss(before ?? NOTHING_LOST, after);
    if (movements.length === 0 || !(await isCountedNow(this.ports, scope, item))) return;
    const { unitCost, parcelId } = after;
    for (const movement of movements) {
      const links = { codOrderId, parcelId };
      await this.ports.movements.record(scope, { ...movement, item, unitCost, links, actorId: null });
    }
  }
}
