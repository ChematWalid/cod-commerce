import type { TenantScope } from '@cod/shared';
import { placesOf } from '../../domain/goods-out';
import { type FoundGoodsOfVariant, isCountedSale, unitsCountedOut } from '../../domain/locations/found-units';
import type { ParcelOut } from '../../domain/locations/parcel-out';
import { negated, netPerPlace, rowsOf, type UnitsAtPlace, unitsIn } from '../../domain/locations/placed-units';
import type { LastShelfCounts } from '../../domain/locations/shelf-counts';
import type { ItemRef, MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { OrderStockLocks, StockedOrder } from '../../domain/ports/order-stock.port';
import type { ParcelOrigins, PlacedMove, PlacedMoves } from '../../domain/ports/placed-moves.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import { type CountedPorts, countsNow } from '../counts-now';
import type { ShelfPlacer } from './shelf-placer.service';

export interface FoundUnitsPorts extends CountedPorts {
  readonly placed: Pick<PlacedMoves, 'ofFulfilment'>;
  readonly origins: Pick<ParcelOrigins, 'lockedOutsOf' | 'setOuts'>;
  readonly locks: Pick<OrderStockLocks, 'order' | 'stock'>;
  readonly placer: Pick<ShelfPlacer, 'give' | 'take'>;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
}

export interface ParcelOutWith {
  readonly parcelId: string;
  readonly storeId: string;
  readonly fulfilmentId: string;
}

export interface FoundUnitsOfParcel extends StockedOrder {
  readonly parcelId: string;
  readonly originId: string | null;
  readonly otherParcelIds: readonly string[];
  readonly fulfilmentId: string;
}

export interface GoneUnitsOfParcel extends FoundUnitsOfParcel {
  readonly actorId: number | null;
}

interface CountedVariant {
  readonly item: ItemRef;
  readonly counts: LastShelfCounts;
}

interface ParcelOuts {
  readonly outs: readonly ParcelOut[];
  readonly outsOfOthers: readonly ParcelOut[];
  readonly moves: ReadonlyMap<string, readonly PlacedMove[]>;
}

interface UnitsBack extends Pick<CountedVariant, 'item'> {
  readonly codOrderId: string;
  readonly unitCost: number | null;
}

const variantsOf = (moves: readonly PlacedMove[]): readonly string[] => [
  ...new Set(moves.map(({ variantId }) => variantId)),
];

const ofVariantIn =
  (moves: ParcelOuts['moves'], variantId: string) =>
  (fulfilmentId: string): readonly PlacedMove[] =>
    (moves.get(fulfilmentId) ?? []).filter((move) => move.variantId === variantId);

const goodsOf = (
  { moves, ...outs }: ParcelOuts,
  variantId: string,
): Pick<FoundGoodsOfVariant, 'variantId' | 'outs' | 'outsOfOthers' | 'movesOf'> => ({
  ...outs,
  variantId,
  movesOf: ofVariantIn(moves, variantId),
});

export class FoundUnits {
  constructor(private readonly ports: FoundUnitsPorts) {}

  async wentOut(scope: TenantScope, { parcelId, storeId, fulfilmentId }: ParcelOutWith): Promise<void> {
    const { origins, placed, items } = this.ports;
    const outs = (await origins.lockedOutsOf(scope, [parcelId])).get(parcelId) ?? [];
    if (outs.at(-1)?.fulfilmentId === fulfilmentId) return;
    const shelfCounts: Record<string, number> = {};
    for (const variantId of variantsOf(await placed.ofFulfilment({ scope, storeId }, fulfilmentId))) {
      shelfCounts[variantId] = (await items.countsOf(scope, { storeId, variantId }))?.shelf ?? 0;
    }
    await origins.setOuts(scope, parcelId, [...outs, { fulfilmentId, shelfCounts }]);
  }

  async keepCounted(scope: TenantScope, parcel: FoundUnitsOfParcel): Promise<readonly string[]> {
    const { storeId, codOrderId, originId, fulfilmentId } = parcel;
    const taken = (await this.ports.placed.ofFulfilment({ scope, storeId }, fulfilmentId)).filter(isCountedSale);
    const counted = await this.countedAmong(scope, parcel, variantsOf(taken));
    if (counted.length === 0) return [];
    const outs = await this.outsBeside(scope, parcel);
    const kept: string[] = [];
    for (const { item, counts } of counted) {
      const { variantId } = item;
      const sales = taken.filter((move) => move.variantId === variantId);
      const places = unitsCountedOut({ ...goodsOf(outs, variantId), sales, originId, counts });
      await this.giveBack(scope, { codOrderId, item, unitCost: sales[0]?.unitCost ?? null }, places);
      if (places.length > 0) kept.push(variantId);
    }
    return kept;
  }

  async goneForGood(scope: TenantScope, parcel: GoneUnitsOfParcel): Promise<void> {
    const { storeId, codOrderId, originId, fulfilmentId, actorId } = parcel;
    const store: StoreScope = { scope, storeId };
    const back = (await this.ports.placed.ofFulfilment(store, fulfilmentId)).filter(({ units }) => units < 0);
    const counted = await this.countedAmong(scope, parcel, variantsOf(back));
    if (counted.length === 0) return;
    const outs = await this.outsBeside(scope, parcel);
    for (const { item, counts } of counted) {
      const { variantId } = item;
      const ofVariant = back.filter((move) => move.variantId === variantId);
      const places = await this.ports.placer.give(store, negated(ofVariant.flatMap(placesOf)));
      const countedOut = unitsCountedOut({ ...goodsOf(outs, variantId), sales: [{ places }], originId, counts });
      const from = netPerPlace([...places, ...negated(countedOut)]);
      const gone = await this.ports.placer.take(store, { variantId, units: unitsIn(rowsOf(from)), from });
      const unitCost = ofVariant[0]?.unitCost ?? null;
      for (const { locationId, units: quantity } of gone) {
        await this.ports.movements.record(scope, {
          ...{ item, unitCost, bucket: 'shelf', direction: 'out', reason: 'theft_or_loss', quantity },
          ...{ links: { codOrderId, locationId }, actorId },
        });
      }
    }
  }

  private async outsBeside(
    scope: TenantScope,
    { parcelId, storeId, otherParcelIds }: FoundUnitsOfParcel,
  ): Promise<ParcelOuts> {
    const outsOf = await this.ports.origins.lockedOutsOf(scope, [parcelId, ...otherParcelIds]);
    const outs = outsOf.get(parcelId) ?? [];
    const store: StoreScope = { scope, storeId };
    const moves = new Map<string, readonly PlacedMove[]>();
    for (const { fulfilmentId } of outs) {
      moves.set(fulfilmentId, await this.ports.placed.ofFulfilment(store, fulfilmentId));
    }
    return { outs, outsOfOthers: otherParcelIds.flatMap((id) => outsOf.get(id) ?? []), moves };
  }

  private async countedAmong(
    scope: TenantScope,
    { codOrderId, storeId }: StockedOrder,
    variantIds: readonly string[],
  ): Promise<readonly CountedVariant[]> {
    if (variantIds.length === 0) return [];
    const { locks } = this.ports;
    const { names } = await locks.order(scope, { codOrderId, storeId });
    const counted: CountedVariant[] = [];
    for (const [variantId, sku] of await locks.stock(scope, variantIds)) {
      const item = { storeId, variantId, name: names.get(variantId) ?? sku, sku };
      const counts = await countsNow(this.ports, scope, item);
      if (counts !== null) counted.push({ item, counts: counts.lastShelfCounts });
    }
    return counted;
  }

  private async giveBack(
    scope: TenantScope,
    { item, unitCost, codOrderId }: UnitsBack,
    places: readonly UnitsAtPlace[],
  ): Promise<void> {
    for (const { locationId, units: quantity } of places) {
      await this.ports.movements.record(scope, {
        ...{ item, unitCost, bucket: 'shelf', direction: 'in', reason: 'found_after_count', quantity },
        ...{ links: { codOrderId, locationId }, actorId: null },
      });
    }
  }
}
