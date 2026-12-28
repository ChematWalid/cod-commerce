import { inOrderLockOrder, type TenantScope } from '@cod/shared';
import { type DispatchedParcel, type GoodsMove, type GoodsOut, goodsOutAfter } from '../domain/goods-out';
import { type Loss, lossOf, movementsOfLoss, NOTHING_LOST } from '../domain/lost-goods';
import type { ItemRef, MovementDraft } from '../domain/ports/movement-recorder.port';
import type { GoodsBook, LockedOrderRow, OrderStockLocks, StockedOrder } from '../domain/ports/order-stock.port';
import type { GoodsBack, GoodsBackBook } from '../domain/ports/return-stock.port';
import { type CountedPorts, countsNow } from './counts-now';
import type { GoodsSettlement } from './goods-settlement.service';

export interface OrderStockPorts extends CountedPorts {
  readonly locks: OrderStockLocks;
  readonly goods: GoodsBook;
  readonly back: Pick<GoodsBackBook, 'ofOrder'>;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
  readonly settlement: Pick<GoodsSettlement, 'settle'>;
}

export interface HeardOrder extends StockedOrder {
  readonly at: Date;
}

interface LockedOrder {
  readonly order: StockedOrder;
  readonly row: LockedOrderRow;
  readonly parcel: DispatchedParcel | null;
}

interface SentVariant {
  readonly item: ItemRef;
  readonly sent: GoodsOut;
  readonly moves: readonly GoodsMove[];
  readonly back: readonly GoodsBack[];
}

interface FollowedGoods {
  readonly item: ItemRef;
  readonly before: GoodsOut | undefined;
  readonly after: GoodsOut;
  readonly loss: Loss;
}

const wasNeverOut = ({ outQty, journalledNet, journalledLost, journalledLostFromShelf }: GoodsOut): boolean =>
  [outQty, journalledNet, journalledLost, journalledLostFromShelf].every((units) => units === 0);

const variantIdsOf = (moves: readonly GoodsMove[]): string[] => [...new Set(moves.map(({ variantId }) => variantId))];

export class OrderStockSync {
  constructor(private readonly ports: OrderStockPorts) {}

  async sync(scope: TenantScope, order: StockedOrder, returnedVariantIds: readonly string[] = []): Promise<void> {
    const { locks } = this.ports;
    let row: LockedOrderRow = { names: new Map(), lostEndId: null, place: 'away' };
    let parcel: LockedOrder['parcel'] = null;
    await inOrderLockOrder({
      orderRows: async () => {
        row = await locks.order(scope, order);
      },
      parcelRows: async () => {
        parcel = await locks.dispatchedParcel(scope, order);
      },
      stock: async () => {
        await this.follow(scope, { order, row, parcel }, returnedVariantIds);
        await this.ports.settlement.settle(scope, order, row.place);
      },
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
      const item = { storeId: order.storeId, variantId, name: row.names.get(variantId) ?? sku, sku };
      const loss = await this.lossOf(scope, locked, { item, sent, moves: ofVariant, back: ofReturns });
      const after = { ...sent, ...loss.goods };
      if (before === undefined && wasNeverOut(after)) continue;
      await goods[before === undefined ? 'start' : 'change'](scope, order, variantId, after);
      await this.journalSale(scope, order, { item, before, after, loss });
      await this.journalLoss(scope, order, { item, before, after, loss });
    }
  }

  private async lossOf(
    scope: TenantScope,
    { row: { lostEndId }, parcel }: LockedOrder,
    { item, sent, moves, back }: SentVariant,
  ): Promise<Loss> {
    if (lostEndId === null && sent.lostEndId === null) return { goods: sent, isShelfLeftAlone: false };
    const counts = await countsNow(this.ports, scope, item);
    return lossOf(sent, { moves, back, parcel, lostEndId, counts });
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
    { item, before, after, loss }: FollowedGoods,
  ): Promise<void> {
    const { unitCost, parcelId } = after;
    const links = { codOrderId, parcelId, endId: after.lostEndId ?? before?.lostEndId ?? null };
    for (const movement of movementsOfLoss(before ?? NOTHING_LOST, loss)) {
      await this.ports.movements.record(scope, { ...movement, item, unitCost, links, actorId: null });
    }
  }
}
