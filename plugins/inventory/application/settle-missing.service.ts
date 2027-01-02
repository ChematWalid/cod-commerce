import { ACTIVITY_ACTIONS, inOrderLockOrder, type SettleMissingBody, type TenantScope } from '@cod/shared';
import { MissingParcelLostError, MissingUnitsChangedError, MissingUnitsNotFoundError } from '../domain/errors';
import { movementsAt, type ShelfPart } from '../domain/locations/shelf-parts';
import { lossChangeOf, movementsOfSettlement, openUnitsOf, unitsAfter } from '../domain/missing-units';
import type {
  MissingEvents,
  MissingGoods,
  MissingGoodsBook,
  MissingSettlement,
} from '../domain/ports/missing-units.port';
import type { BucketCounts, ItemRef, MovementDraft } from '../domain/ports/movement-recorder.port';
import type { GoodsBook, LockedOrderRow, OrderStockLocks } from '../domain/ports/order-stock.port';
import type {
  StockActivityLog,
  StockCaller,
  StockPlaces,
  StockRequest,
  StockRequests,
} from '../domain/ports/stock-desk.port';
import { type CountedPorts, countsNow } from './counts-now';
import type { GoodsSettlement } from './goods-settlement.service';
import type { ShelfPlacer } from './locations/shelf-placer.service';
import type { PackagingFollower } from './packaging/packaging-follower.service';
import { claimRequest } from './repeated-request';

export interface SettleMissingPorts extends CountedPorts {
  readonly requests: StockRequests;
  readonly missing: MissingGoodsBook;
  readonly locks: OrderStockLocks;
  readonly goods: Pick<GoodsBook, 'outOf'>;
  readonly places: Pick<StockPlaces, 'openAt'>;
  readonly placer: Pick<ShelfPlacer, 'give' | 'originOf'>;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
  readonly events: MissingEvents;
  readonly activity: StockActivityLog;
  readonly settlement: Pick<GoodsSettlement, 'settle'>;
  readonly packaging: Pick<PackagingFollower, 'follow'>;
  readonly now: () => Date;
}

interface LockedMissing {
  readonly goods: MissingGoods;
  readonly item: ItemRef;
  readonly standing: Omit<LockedOrderRow, 'names' | 'lostEndId'>;
}

interface Settled extends LockedMissing {
  readonly settlementId: string;
  readonly body: SettleMissingBody;
}

interface SettledStock {
  readonly settlement: MissingSettlement;
  readonly parts: readonly ShelfPart[];
  readonly unitCost: number | null;
}

export class SettleMissingService {
  constructor(private readonly ports: SettleMissingPorts) {}

  async settle(caller: StockCaller, id: string, body: SettleMissingBody, request: StockRequest): Promise<MissingGoods> {
    const { id: settlementId, isRepeated } = await claimRequest(this.ports, caller, request);
    const named = await this.found(caller, id);
    if (isRepeated) return named;
    const locked = await this.locked(caller, named);
    if (locked.standing.place === 'lost') throw new MissingParcelLostError();
    if (openUnitsOf(locked.goods, body.from) !== body.seen) throw new MissingUnitsChangedError();
    return this.apply(caller, { ...locked, settlementId, body });
  }

  private async found(caller: StockCaller, id: string): Promise<MissingGoods> {
    const goods = await this.ports.missing.find(caller, id);
    if (goods === null) throw new MissingUnitsNotFoundError();
    return goods;
  }

  private async locked(caller: StockCaller, named: MissingGoods): Promise<LockedMissing> {
    const { locks } = this.ports;
    const { scope, storeId } = caller;
    const { variantId } = named;
    let row: LockedOrderRow = { names: new Map(), lostEndId: null, place: 'away', hasReachedBuyer: false };
    let sku = '';
    await inOrderLockOrder({
      orderRows: async () => {
        row = await locks.order(scope, named);
      },
      parcelRows: () => locks.dispatchedParcel(scope, named),
      stock: async () => {
        sku = (await locks.stock(scope, [variantId])).get(variantId) ?? '';
      },
    });
    const { names, ...standing } = row;
    const item = { storeId, variantId, name: names.get(variantId) ?? sku, sku };
    return { goods: await this.found(caller, named.id), item, standing };
  }

  private async apply(caller: StockCaller, settled: Settled): Promise<MissingGoods> {
    const { scope, actorId } = caller;
    const { goods, item, standing, body } = settled;
    const counts = await countsNow(this.ports, scope, item);
    const sent = (await this.ports.goods.outOf(scope, goods)).get(goods.variantId);
    const parts = await this.partsOf(caller, body, goods.parcelId ?? sent?.parcelId ?? null);
    const at = { counts, locationId: parts[0]?.locationId ?? null };
    const settlement = { ...settlementOf(settled, at), actorId, settledAt: this.ports.now() };
    const journalledLost = goods.journalledLost + settlement.journalledLost;
    const after = { ...goods, ...unitsAfter(goods, body), journalledLost };
    await this.ports.missing.settle(caller, after, settlement);
    await this.moveStock(caller, settled, { settlement, parts, unitCost: sent?.unitCost ?? null });
    await this.ports.events.settled(scope, goods, settlement);
    await this.tell(caller, settled);
    await this.ports.settlement.settle(scope, goods, standing.place);
    await this.ports.packaging.follow(scope, goods, standing);
    return after;
  }

  private async partsOf(
    caller: StockCaller,
    { outcome, quantity: units, locationId }: SettleMissingBody,
    parcelId: string | null,
  ): Promise<readonly ShelfPart[]> {
    if (outcome !== 'restock') return [];
    if (locationId !== undefined)
      return [{ locationId: (await this.ports.places.openAt(caller, locationId)).id, units }];
    const originId = await this.ports.placer.originOf(caller.scope, parcelId);
    return this.ports.placer.give(caller, [{ locationId: originId, units }]);
  }

  private async moveStock(
    { scope, actorId }: StockCaller,
    { goods: { codOrderId, parcelId, returnId }, item }: Settled,
    { settlement, parts, unitCost }: SettledStock,
  ): Promise<void> {
    const { note } = settlement;
    const moved = movementsOfSettlement(settlement).flatMap((movement) =>
      movementsAt(movement, movement.bucket === 'shelf' ? parts : []),
    );
    for (const { movement, at } of moved) {
      const links = { codOrderId, parcelId, returnId, ...at };
      await this.ports.movements.record(scope, { ...movement, item, unitCost, note, links, actorId });
    }
  }

  private tell(caller: StockCaller, { goods, item, settlementId, body }: Settled): Promise<void> {
    const { returnId, codOrderId } = goods;
    const { from, outcome, quantity } = body;
    return this.ports.activity.record(caller, {
      action: ACTIVITY_ACTIONS.MISSING_UNITS_SETTLED,
      variant: item,
      summary: `Missing units settled: ${item.name}`,
      reason: outcome,
      moved: { settlementId, returnId, codOrderId, from, quantity },
    });
  }
}

function settlementOf(
  { settlementId: id, goods: { journalledLost: lostSoFar }, body }: Settled,
  { counts, locationId }: { readonly counts: BucketCounts | null; readonly locationId: string | null },
): Omit<MissingSettlement, 'actorId' | 'settledAt'> {
  const { from, outcome, quantity, note = null } = body;
  const isCounted = counts !== null;
  const journalledLost = lossChangeOf(body, { journalledLost: lostSoFar, isCounted });
  const settled = { id, from, outcome, quantity, note, isCounted, journalledLost };
  if (counts === null) return { ...settled, locationId: null, shelfCounts: 0, damagedCounts: 0 };
  return { ...settled, locationId, shelfCounts: counts.shelf, damagedCounts: counts.damaged };
}
