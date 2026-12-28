import { inOrderLockOrder, type TenantScope } from '@cod/shared';
import {
  type DispatchedParcel,
  type GoodsMove,
  type GoodsOut,
  goodsOutAfter,
  placesAfter,
  reroutesSince,
} from '../domain/goods-out';
import { changesBetween, type PlaceUnits, type Rerouted } from '../domain/locations/placed-units';
import { type Loss, lossOf, movementsOfLoss, NOTHING_LOST } from '../domain/lost-goods';
import type { ItemRef, MovementDraft, MovementLinks } from '../domain/ports/movement-recorder.port';
import type {
  GoodsBook,
  JournalledPlaces,
  LockedOrderRow,
  OrderStockLocks,
  StockedOrder,
} from '../domain/ports/order-stock.port';
import type { GoodsBack, GoodsBackBook } from '../domain/ports/return-stock.port';
import { type CountedPorts, countsNow } from './counts-now';
import type { GoodsSettlement } from './goods-settlement.service';

export interface OrderStockPorts extends CountedPorts {
  readonly locks: OrderStockLocks;
  readonly goods: GoodsBook;
  readonly places: JournalledPlaces;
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

interface PlacedGoods {
  readonly told: PlaceUnits;
  readonly now: PlaceUnits;
  readonly reroutes: readonly Rerouted[];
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
    const { locks, goods, back, places } = this.ports;
    const { order, row, parcel } = locked;
    const soldVariantIds = variantIdsOf(await goods.movesOf(scope, order));
    const skus = await locks.stock(scope, [...soldVariantIds, ...returnedVariantIds]);
    const moves = await goods.movesOf(scope, order);
    const known = await goods.outOf(scope, order);
    const told = await places.ofOrder(scope, order);
    const returned = await back.ofOrder(scope, order);
    for (const [variantId, sku] of skus) {
      const before = known.get(variantId);
      const ofVariant = moves.filter((move) => move.variantId === variantId);
      const sent = goodsOutAfter(before, ofVariant, parcel);
      const ofReturns = returned.filter((goodsBack) => goodsBack.variantId === variantId);
      const item = { storeId: order.storeId, variantId, name: row.names.get(variantId) ?? sku, sku };
      const loss = await this.lossOf(scope, locked, { item, sent, moves: ofVariant, back: ofReturns });
      const after = { ...sent, ...loss.goods };
      const toldPlaces = told.get(variantId) ?? new Map<string, number>();
      const reroutes = reroutesSince(toldPlaces, ofVariant);
      const placed = { told: toldPlaces, now: placesAfter(ofVariant), reroutes };
      if (before === undefined && wasNeverOut(after) && placed.now.size === 0) continue;
      await goods[before === undefined ? 'start' : 'change'](scope, order, variantId, after);
      const followed = { item, before, after, loss };
      await this.journalSale(scope, order, followed);
      await this.journalPlaces(scope, order, followed, placed);
      await this.journalLoss(scope, order, followed);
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

  private async journalSale(scope: TenantScope, order: StockedOrder, goods: FollowedGoods): Promise<void> {
    const left = goods.after.journalledNet - (goods.before?.journalledNet ?? 0);
    if (left !== 0) await this.recordLeft(scope, order, goods, left);
  }

  private async journalPlaces(
    scope: TenantScope,
    order: StockedOrder,
    goods: FollowedGoods,
    { told, now, reroutes }: PlacedGoods,
  ): Promise<void> {
    for (const { locationId, units: left } of changesBetween(told, now)) {
      const rerouted = left < 0 ? reroutes.findLast((route) => route.locationId === locationId) : undefined;
      const at = { locationId, ...(rerouted === undefined ? {} : { closedLocationId: rerouted.closedId }) };
      await this.recordLeft(scope, order, goods, left, at);
      await this.ports.places.save(scope, order, goods.item.variantId, {
        locationId,
        units: now.get(locationId) ?? 0,
      });
    }
  }

  // eslint-disable-next-line max-params -- the movement of one variant, and where it was
  private async recordLeft(
    scope: TenantScope,
    { codOrderId }: StockedOrder,
    { item, after }: FollowedGoods,
    left: number,
    at: Pick<MovementLinks, 'locationId' | 'closedLocationId'> = {},
  ): Promise<void> {
    await this.ports.movements.record(scope, {
      item,
      bucket: 'shelf',
      ...(left > 0
        ? { direction: 'out', reason: 'order_dispatched' }
        : { direction: 'in', reason: 'dispatch_cancelled' }),
      quantity: Math.abs(left),
      unitCost: after.unitCost,
      links: { codOrderId, parcelId: after.parcelId, ...at },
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
