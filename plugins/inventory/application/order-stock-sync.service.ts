import { inOrderLockOrder, type TenantScope } from '@cod/shared';
import {
  type DispatchedParcel,
  type GoodsMove,
  type GoodsOut,
  goodsOutAfter,
  leftWithParcel,
  placedUnitsToTell,
  reroutesToTell,
  unplacedUnitsToTell,
  untoldOf,
} from '../domain/goods-out';
import { type PlaceUnits, rowsOf } from '../domain/locations/placed-units';
import { NEVER_COUNTED } from '../domain/locations/shelf-counts';
import { type Loss, lossOf, lossUnchanged } from '../domain/lost-goods';
import type { ItemRef, MovementDraft, MovementLinks } from '../domain/ports/movement-recorder.port';
import type {
  GoodsBook,
  LockedOrderRow,
  LostPlaces,
  OrderStockLocks,
  StockedOrder,
} from '../domain/ports/order-stock.port';
import type { GoodsBack, GoodsBackBook } from '../domain/ports/return-stock.port';
import { type CountedPorts, countsNow } from './counts-now';
import type { GoodsSettlement } from './goods-settlement.service';
import type { FollowedLoss, LossJournal } from './loss-journal';
import type { PackagingFollower } from './packaging/packaging-follower.service';

export interface OrderStockPorts extends CountedPorts {
  readonly locks: OrderStockLocks;
  readonly goods: GoodsBook;
  readonly back: Pick<GoodsBackBook, 'ofOrder'>;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
  readonly lost: Pick<LostPlaces, 'of'>;
  readonly losses: Pick<LossJournal, 'tell'>;
  readonly settlement: Pick<GoodsSettlement, 'settle'>;
  readonly packaging: Pick<PackagingFollower, 'follow'>;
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

interface UnitsToTell {
  readonly unplaced: number;
  readonly placed: PlaceUnits;
}

const wasNeverOut = ({ outQty, journalledLost, journalledLostFromShelf }: GoodsOut): boolean =>
  [outQty, journalledLost, journalledLostFromShelf].every((units) => units === 0);

const variantIdsOf = (moves: readonly GoodsMove[]): string[] => [...new Set(moves.map(({ variantId }) => variantId))];

export class OrderStockSync {
  constructor(private readonly ports: OrderStockPorts) {}

  async sync(scope: TenantScope, order: StockedOrder, returnedVariantIds: readonly string[] = []): Promise<void> {
    const { locks } = this.ports;
    let row: LockedOrderRow = { names: new Map(), lostEndId: null, place: 'away', hasReachedBuyer: false };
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
        await this.ports.packaging.follow(scope, order, row);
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
      const toTell = await this.toTell(scope, item, ofVariant);
      const hasNoLine = toTell.unplaced === 0 && toTell.placed.size === 0;
      const leftNothing = wasNeverOut(after) && hasNoLine && !leftWithParcel(ofVariant, parcel);
      if (before === undefined && leftNothing && !loss.isShelfLeftAlone) continue;
      await goods[before === undefined ? 'start' : 'change'](scope, order, variantId, after);
      const followed = { item, before, after, loss, moves: ofVariant };
      await this.tellMoves(scope, order, { ...followed, ...toTell });
      await this.ports.losses.tell(scope, order, followed);
    }
  }

  private async lossOf(
    scope: TenantScope,
    { order, row: { lostEndId }, parcel }: LockedOrder,
    { item, sent, moves, back }: SentVariant,
  ): Promise<Loss> {
    if (lostEndId === null && sent.lostEndId === null) return lossUnchanged(sent);
    const counts = await countsNow(this.ports, scope, item);
    const lostPlaces = await this.ports.lost.of(scope, order, item.variantId);
    return lossOf(sent, { moves, back, parcel, lostEndId, lostPlaces, counts });
  }

  private async toTell(scope: TenantScope, item: ItemRef, moves: readonly GoodsMove[]): Promise<UnitsToTell> {
    const { lastShelfCounts = NEVER_COUNTED } = (await this.ports.items.countsOf(scope, item)) ?? {};
    return {
      unplaced: unplacedUnitsToTell(moves, lastShelfCounts),
      placed: placedUnitsToTell(moves, lastShelfCounts),
    };
  }

  private async tellMoves(scope: TenantScope, order: StockedOrder, goods: FollowedLoss & UnitsToTell): Promise<void> {
    const { moves, unplaced, placed } = goods;
    if (unplaced !== 0) await this.recordLeft(scope, order, goods, unplaced);
    const reroutes = reroutesToTell(moves);
    for (const { locationId, units } of rowsOf(placed)) {
      const rerouted = units < 0 ? reroutes.findLast((route) => route.locationId === locationId) : undefined;
      const at = { locationId, ...(rerouted === undefined ? {} : { closedLocationId: rerouted.closedId }) };
      await this.recordLeft(scope, order, goods, units, at);
    }
    await this.ports.goods.markTold(
      scope,
      untoldOf(moves).map(({ movementId }) => movementId),
    );
  }

  // eslint-disable-next-line max-params -- the movement of one variant, and where it was
  private async recordLeft(
    scope: TenantScope,
    { codOrderId }: StockedOrder,
    { item, after }: FollowedLoss,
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
}
