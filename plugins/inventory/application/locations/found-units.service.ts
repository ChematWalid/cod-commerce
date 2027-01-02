import type { TenantScope } from '@cod/shared';
import { isCountedSale, unitsCountedOut } from '../../domain/locations/found-units';
import type { ParcelOut } from '../../domain/locations/parcel-out';
import type { UnitsAtPlace } from '../../domain/locations/placed-units';
import type { MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { OrderStockLocks } from '../../domain/ports/order-stock.port';
import type { ParcelOrigins, PlacedMove, PlacedMoves } from '../../domain/ports/placed-moves.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import { type CountedPorts, countsNow } from '../counts-now';

export interface FoundUnitsPorts extends CountedPorts {
  readonly placed: Pick<PlacedMoves, 'ofFulfilment'>;
  readonly origins: Pick<ParcelOrigins, 'outsOf' | 'setOuts'>;
  readonly locks: Pick<OrderStockLocks, 'order' | 'stock'>;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
}

export interface ParcelOutWith {
  readonly parcelId: string;
  readonly storeId: string;
  readonly fulfilmentId: string;
}

export interface FoundUnitsOfParcel extends ParcelOutWith {
  readonly codOrderId: string;
  readonly originId: string | null;
  readonly settledParcelIds: readonly string[];
}

const variantsOf = (moves: readonly PlacedMove[]): readonly string[] => [
  ...new Set(moves.map(({ variantId }) => variantId)),
];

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
    const { placed, origins, locks } = this.ports;
    const { parcelId, storeId, codOrderId, settledParcelIds, originId } = parcel;
    const store = { scope, storeId };
    const taken = (await placed.ofFulfilment(store, parcel.fulfilmentId)).filter(isCountedSale);
    const outsOf = await origins.outsOf(scope, [parcelId, ...settledParcelIds]);
    const outs = outsOf.get(parcelId) ?? [];
    if (taken.length === 0 || outs.length === 0) return [];
    const outsOfSettled = settledParcelIds.flatMap((id) => outsOf.get(id) ?? []);
    const moves = await this.movesWith(store, outs);
    const { names } = await locks.order(scope, { codOrderId, storeId });
    const kept: string[] = [];
    for (const [variantId, sku] of await locks.stock(scope, variantsOf(taken))) {
      const item = { storeId, variantId, name: names.get(variantId) ?? sku, sku };
      const counts = await countsNow(this.ports, scope, item);
      if (counts === null) continue;
      const ofVariant = (move: PlacedMove): boolean => move.variantId === variantId;
      const movesOf = (id: string): readonly PlacedMove[] => (moves.get(id) ?? []).filter(ofVariant);
      const sales = taken.filter(ofVariant);
      const found = { variantId, outs, outsOfSettled, movesOf, sales, originId, counts: counts.lastShelfCounts };
      const countedOut = unitsCountedOut(found);
      await this.putBack(scope, { codOrderId, item, unitCost: sales[0]?.unitCost ?? null }, countedOut);
      if (countedOut.length > 0) kept.push(variantId);
    }
    return kept;
  }

  private async putBack(
    scope: TenantScope,
    { codOrderId, ...goods }: Pick<MovementDraft, 'item' | 'unitCost'> & { readonly codOrderId: string },
    places: readonly UnitsAtPlace[],
  ): Promise<void> {
    for (const { locationId, units } of places) {
      await this.ports.movements.record(scope, {
        ...{ ...goods, bucket: 'shelf', direction: 'in', reason: 'found_after_count', quantity: units },
        ...{ links: { codOrderId, locationId }, actorId: null },
      });
    }
  }

  private async movesWith(
    store: StoreScope,
    outs: readonly ParcelOut[],
  ): Promise<ReadonlyMap<string, readonly PlacedMove[]>> {
    const moves = new Map<string, readonly PlacedMove[]>();
    for (const { fulfilmentId } of outs) {
      moves.set(fulfilmentId, await this.ports.placed.ofFulfilment(store, fulfilmentId));
    }
    return moves;
  }
}
