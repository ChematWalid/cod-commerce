import type { ReturnLine, TenantScope } from '@cod/shared';
import { type GoodsMove, type GoodsOut, nothingOutOf } from '../domain/goods-out';
import { movementsAt, type ShelfPart } from '../domain/locations/shelf-parts';
import type { BucketCounts, ItemRef, MovementDraft } from '../domain/ports/movement-recorder.port';
import type { GoodsBook, LockedOrderRow, OrderStockLocks } from '../domain/ports/order-stock.port';
import type { GoodsBack, GoodsBackBook } from '../domain/ports/return-stock.port';
import {
  movementsOfReturn,
  NOTHING_MOVED,
  putBackAt,
  type ReturnEffect,
  returnEffectOf,
  sentGoodsOf,
} from '../domain/return-effect';
import { type CountedPorts, countsNow } from './counts-now';
import type { GoodsSettlement } from './goods-settlement.service';
import type { ShelfPlacer } from './locations/shelf-placer.service';
import type { HeardOrder } from './order-stock-sync.service';

export interface ProcessedReturn extends HeardOrder {
  readonly returnId: string;
  readonly parcelId: string | null;
  readonly lines: readonly ReturnLine[];
  readonly locationId?: string | null;
}

export interface ApplyReturnPorts extends CountedPorts {
  readonly orders: {
    sync(scope: TenantScope, order: HeardOrder, returnedVariantIds: readonly string[]): Promise<void>;
  };
  readonly locks: OrderStockLocks;
  readonly goods: Pick<GoodsBook, 'movesOf' | 'outOf' | 'start'>;
  readonly back: Pick<GoodsBackBook, 'ofOrder' | 'add'>;
  readonly placer: Pick<ShelfPlacer, 'give' | 'take' | 'originOf'>;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
  readonly settlement: Pick<GoodsSettlement, 'settle'>;
}

interface ReturnedVariant {
  readonly item: ItemRef;
  readonly line: ReturnLine;
  readonly moves: readonly GoodsMove[];
  readonly sent: GoodsOut;
  readonly earlier: readonly GoodsBack[];
}

interface PlacedEffect extends ReturnEffect {
  readonly parts: readonly ShelfPart[];
}

const variantIdsOf = ({ lines }: ProcessedReturn): string[] => lines.map(({ variantId }) => variantId);

const unitsOf = (rows: readonly GoodsBack[]): number =>
  rows.reduce(
    (sum, { restockedQty, damagedQty, missingQty, writtenOffQty }) =>
      sum + restockedQty + damagedQty + missingQty + writtenOffQty,
    0,
  );

export class ApplyReturnService {
  constructor(private readonly ports: ApplyReturnPorts) {}

  async apply(scope: TenantScope, processed: ProcessedReturn): Promise<void> {
    await this.ports.orders.sync(scope, processed, variantIdsOf(processed));
    const { names, place } = await this.ports.locks.order(scope, processed);
    for (const variant of await this.returnedVariants(scope, processed, names)) {
      const counts = await countsNow(this.ports, scope, variant.item);
      const effect = this.effectOf(variant, counts);
      const parts = await this.partsOf(scope, processed, variant, effect);
      await this.keepFigures(scope, processed, variant.line, { ...effect, counts, parts });
      await this.moveStock(scope, processed, variant, { ...effect, parts });
    }
    await this.ports.settlement.settle(scope, processed, place);
  }

  private async returnedVariants(
    scope: TenantScope,
    processed: ProcessedReturn,
    names: LockedOrderRow['names'],
  ): Promise<readonly ReturnedVariant[]> {
    const { locks, goods, back } = this.ports;
    const { storeId, lines } = processed;
    const parcel = await locks.dispatchedParcel(scope, processed);
    const skus = await locks.stock(scope, variantIdsOf(processed));
    const moves = await goods.movesOf(scope, processed);
    const known = await goods.outOf(scope, processed);
    const earlier = await back.ofOrder(scope, processed);
    const variants: ReturnedVariant[] = [];
    for (const line of lines) {
      const { variantId } = line;
      const sku = skus.get(variantId) ?? '';
      const ofVariant = moves.filter((move) => move.variantId === variantId);
      const sent = known.get(variantId) ?? nothingOutOf(ofVariant, parcel);
      if (!known.has(variantId)) await goods.start(scope, processed, variantId, sent);
      variants.push({
        item: { storeId, variantId, name: names.get(variantId) ?? sku, sku },
        line,
        moves: ofVariant,
        sent,
        earlier: earlier.filter((row) => row.variantId === variantId),
      });
    }
    return variants;
  }

  private effectOf({ line, moves, sent, earlier }: ReturnedVariant, counts: BucketCounts | null): ReturnEffect {
    if (counts === null) return NOTHING_MOVED;
    return returnEffectOf(sentGoodsOf(sent.outQty, unitsOf(earlier), moves, counts.shelf), line);
  }

  private async partsOf(
    scope: TenantScope,
    { storeId, locationId, parcelId }: ProcessedReturn,
    { item: { variantId }, moves, sent }: ReturnedVariant,
    { shelfDelta }: ReturnEffect,
  ): Promise<readonly ShelfPart[]> {
    const { placer } = this.ports;
    if (shelfDelta === 0) return [];
    if (shelfDelta < 0) {
      return placer.take({ scope, storeId }, { variantId, units: -shelfDelta, from: putBackAt(moves) });
    }
    const wantedId = locationId ?? (await placer.originOf(scope, parcelId ?? sent.parcelId));
    return placer.give({ scope, storeId }, [{ locationId: wantedId, units: shelfDelta }]);
  }

  private keepFigures(
    scope: TenantScope,
    processed: ProcessedReturn,
    { variantId, restockQty: restockedQty, damagedQty, missingQty }: ReturnLine,
    {
      shelfDelta: shelfMoved,
      damagedDelta: damagedMoved,
      counts,
      parts,
    }: PlacedEffect & { counts: BucketCounts | null },
  ): Promise<void> {
    return this.ports.back.add(scope, processed, {
      returnId: processed.returnId,
      variantId,
      restockedQty,
      damagedQty,
      missingQty,
      missingSince: missingQty > 0 ? processed.at : null,
      writtenOffQty: 0,
      shelfMoved,
      shelfPlaces: parts.map(({ locationId, units }) => ({ locationId, units: shelfMoved > 0 ? units : -units })),
      damagedMoved,
      shelfCounts: counts?.shelf ?? 0,
      damagedCounts: counts?.damaged ?? 0,
    });
  }

  private async moveStock(
    scope: TenantScope,
    { codOrderId, parcelId, returnId }: ProcessedReturn,
    { item, sent }: ReturnedVariant,
    { parts, ...effect }: PlacedEffect,
  ): Promise<void> {
    const placed = movementsOfReturn(effect).flatMap((movement) =>
      movementsAt(movement, movement.bucket === 'shelf' ? parts : []),
    );
    for (const { movement, at } of placed) {
      await this.ports.movements.record(scope, {
        ...movement,
        item,
        unitCost: sent.unitCost,
        links: { codOrderId, parcelId, returnId, ...at },
        actorId: null,
      });
    }
  }
}
