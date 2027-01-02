import type { StockReason, TenantScope } from '@cod/shared';
import { countedInFrom, isCountedSale, unitsCountedIn, unitsCountedOut } from '../../domain/locations/found-units';
import type { ParcelOut } from '../../domain/locations/parcel-out';
import { netPerPlace, type UnitsAtPlace, unitsIn } from '../../domain/locations/placed-units';
import type { LastShelfCounts } from '../../domain/locations/shelf-counts';
import type { ItemRef, MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { OrderStockLocks, StockedOrder } from '../../domain/ports/order-stock.port';
import type { ParcelOrigins, PlacedMove, PlacedMoves } from '../../domain/ports/placed-moves.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import { type CountedPorts, countsNow } from '../counts-now';
import type { ShelfPlacer } from './shelf-placer.service';

export interface FoundUnitsPorts extends CountedPorts {
  readonly placed: Pick<PlacedMoves, 'ofFulfilment'>;
  readonly origins: Pick<ParcelOrigins, 'outsOf' | 'setOuts'>;
  readonly locks: Pick<OrderStockLocks, 'order' | 'stock'>;
  readonly placer: Pick<ShelfPlacer, 'take'>;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
}

export interface ParcelOutWith {
  readonly parcelId: string;
  readonly storeId: string;
  readonly fulfilmentId: string;
}

export interface ParcelBeside extends StockedOrder {
  readonly parcelId: string;
  readonly originId: string | null;
  readonly otherParcelIds: readonly string[];
}

export interface FoundUnitsOfParcel extends ParcelBeside {
  readonly fulfilmentId: string;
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

interface Correction extends CountedVariant {
  readonly codOrderId: string;
  readonly unitCost: number | null;
  readonly direction: 'in' | 'out';
  readonly reason: StockReason;
}

const variantsOf = (moves: readonly PlacedMove[]): readonly string[] => [
  ...new Set(moves.map(({ variantId }) => variantId)),
];

const ofVariantIn =
  (moves: ParcelOuts['moves'], variantId: string) =>
  (fulfilmentId: string): readonly PlacedMove[] =>
    (moves.get(fulfilmentId) ?? []).filter((move) => move.variantId === variantId);

export class FoundUnits {
  constructor(private readonly ports: FoundUnitsPorts) {}

  async wentOut(scope: TenantScope, { parcelId, storeId, fulfilmentId }: ParcelOutWith): Promise<void> {
    const { origins, placed, items } = this.ports;
    const outs = (await origins.outsOf(scope, [parcelId])).get(parcelId) ?? [];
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
    const { moves, ...outs } = await this.outsBeside(scope, parcel);
    if (taken.length === 0 || outs.outs.length === 0) return [];
    const kept: string[] = [];
    for (const { item, counts } of await this.countedAmong(scope, parcel, variantsOf(taken))) {
      const { variantId } = item;
      const sales = taken.filter((move) => move.variantId === variantId);
      const goods = { ...outs, variantId, movesOf: ofVariantIn(moves, variantId), sales, originId, counts };
      const places = unitsCountedOut(goods);
      const back = { direction: 'in', reason: 'found_after_count', unitCost: sales[0]?.unitCost ?? null } as const;
      await this.correct(scope, { ...back, codOrderId, item, counts }, places);
      if (places.length > 0) kept.push(variantId);
    }
    return kept;
  }

  async neverLeft(scope: TenantScope, parcel: ParcelBeside): Promise<void> {
    const { codOrderId, storeId, originId, parcelId } = parcel;
    const { moves, ...beside } = await this.outsBeside(scope, parcel);
    const sales = [...moves.values()].flat().filter(isCountedSale);
    let outs = beside.outs;
    for (const { item, counts } of await this.countedAmong(scope, parcel, variantsOf(sales))) {
      const { variantId } = item;
      const goods = { ...beside, variantId, movesOf: ofVariantIn(moves, variantId), originId, counts };
      const countedIn = unitsCountedIn(goods);
      if (countedIn.length === 0) continue;
      const unitCost = sales.findLast((move) => move.variantId === variantId)?.unitCost ?? null;
      const off = { direction: 'out', reason: 'never_sent_after_count', unitCost } as const;
      const places = countedIn.flatMap((units) => units.places);
      const wanted = { variantId, units: unitsIn(places), from: netPerPlace(places) };
      const taken = await this.ports.placer.take({ scope, storeId }, wanted);
      await this.correct(scope, { ...off, codOrderId, item, counts }, taken);
      const ended = new Set(countedIn.map(({ out }) => out.fulfilmentId));
      outs = countedInFrom(outs, ended, variantId);
    }
    if (outs !== beside.outs) await this.ports.origins.setOuts(scope, parcelId, outs);
  }

  private async outsBeside(
    scope: TenantScope,
    { parcelId, storeId, otherParcelIds }: ParcelBeside,
  ): Promise<ParcelOuts> {
    const outsOf = await this.ports.origins.outsOf(scope, [parcelId, ...otherParcelIds]);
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

  private async correct(
    scope: TenantScope,
    { item, unitCost, direction, reason, codOrderId }: Correction,
    places: readonly UnitsAtPlace[],
  ): Promise<void> {
    for (const { locationId, units: quantity } of places) {
      await this.ports.movements.record(scope, {
        ...{ item, unitCost, bucket: 'shelf', direction, reason, quantity },
        ...{ links: { codOrderId, locationId }, actorId: null },
      });
    }
  }
}
