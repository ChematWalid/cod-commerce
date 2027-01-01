import type { TenantScope } from '@cod/shared';
import { isCountedSale, unitsCountedOut } from '../../domain/locations/found-units';
import type { MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { OrderStockLocks } from '../../domain/ports/order-stock.port';
import type { PlacedMoves } from '../../domain/ports/placed-moves.port';
import { type CountedPorts, countsNow } from '../counts-now';

export interface FoundUnitsPorts extends CountedPorts {
  readonly placed: Pick<PlacedMoves, 'ofFulfilment'>;
  readonly locks: Pick<OrderStockLocks, 'order' | 'stock'>;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
}

export interface FoundUnitsOfParcel {
  readonly storeId: string;
  readonly codOrderId: string;
  readonly leftWith: string;
  readonly fulfilmentId: string;
  readonly originId: string | null;
  readonly wasSentAgain: boolean;
}

export class FoundUnits {
  constructor(private readonly ports: FoundUnitsPorts) {}

  async keepCounted(scope: TenantScope, parcel: FoundUnitsOfParcel): Promise<void> {
    const { placed, locks, movements } = this.ports;
    const { storeId, codOrderId, leftWith, fulfilmentId } = parcel;
    const store = { scope, storeId };
    const taken = (await placed.ofFulfilment(store, fulfilmentId)).filter(isCountedSale);
    if (taken.length === 0) return;
    const earlier = await placed.ofFulfilment(store, leftWith);
    const { names } = await locks.order(scope, { codOrderId, storeId });
    for (const [variantId, sku] of await locks.stock(scope, [...new Set(taken.map((sale) => sale.variantId))])) {
      const item = { storeId, variantId, name: names.get(variantId) ?? sku, sku };
      const counts = await countsNow(this.ports, scope, item);
      if (counts === null) continue;
      const ofVariant = (move: { readonly variantId: string }): boolean => move.variantId === variantId;
      const sales = taken.filter(ofVariant);
      const goods = { ...parcel, earlier: earlier.filter(ofVariant), sales, counts: counts.lastShelfCounts };
      for (const { locationId, units } of unitsCountedOut(goods)) {
        await movements.record(scope, {
          ...{ item, bucket: 'shelf', direction: 'in', reason: 'found_after_count', quantity: units },
          ...{ unitCost: sales[0]?.unitCost ?? null, links: { codOrderId, locationId }, actorId: null },
        });
      }
    }
  }
}
