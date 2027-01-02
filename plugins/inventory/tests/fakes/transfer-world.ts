import { toSnowflake } from '@cod/shared';
import { TransferStockService } from '../../application/locations/transfer-stock.service';
import type { LocationActivity } from '../../domain/ports/locations.port';
import type { MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { KeptVariant, StockActivity, StockItem, StockRequest } from '../../domain/ports/stock-desk.port';
import { LocationWorld } from './location-world';
import { RequestKeys } from './request-keys';
import { CALLER } from './stock-world';

export class TransferWorld {
  readonly caller = CALLER;
  readonly locationWorld = new LocationWorld();
  readonly movements: MovementDraft[] = [];
  readonly activities: (StockActivity | LocationActivity)[] = [];
  readonly locked: string[] = [];
  readonly deleted = new Set<string>();
  readonly stopsWhileLocked = new Set<string>();
  private readonly variantIds: string[] = [];
  private readonly requests = new RequestKeys('8');
  private lastId = 0;
  private readonly service = new TransferStockService({
    products: { keptVariantsOf: (_caller, ids) => Promise.resolve(this.keptAmong(ids)) },
    shelf: {
      lock: (_scope, ids) => {
        this.locked.push(...ids);
        return Promise.resolve(new Set(ids.filter((id) => !this.stopsWhileLocked.has(id))));
      },
    },
    items: { ofVariants: (_caller, ids) => Promise.resolve(ids.map(itemOf)) },
    book: this.locationWorld.book,
    locations: { ofStore: () => Promise.resolve([...this.locationWorld.locations.values()]) },
    away: { countedVariantsAwayFrom: (_store, { id }) => this.awayFrom(id) },
    movements: {
      record: (_scope, draft) => {
        this.movements.push(draft);
        return Promise.resolve();
      },
    },
    requests: this.requests,
    activity: {
      record: (_caller, activity) => Promise.resolve(void this.activities.push(activity)),
      recordLocation: (_caller, activity) => Promise.resolve(void this.activities.push(activity)),
    },
    nextId: () => `9${String((this.lastId += 1))}`,
    now: () => new Date(),
  });

  counted(variantId: string, units: number): void {
    this.variantIds.push(variantId);
    this.locationWorld.onHand.set(variantId, units);
  }

  request(): StockRequest {
    return this.requests.fresh();
  }

  transfer(variantId: string, [from, to]: readonly [string, string], quantity: number, request?: StockRequest) {
    const body = { variantId, fromLocationId: toSnowflake(from), toLocationId: toSnowflake(to), quantity };
    return this.service.transfer(CALLER, body, request ?? this.requests.fresh());
  }

  consolidate(toLocationId: string): Promise<number> {
    return this.service.consolidate(CALLER, { toLocationId: toSnowflake(toLocationId) });
  }

  told() {
    return this.movements.map(({ reason, direction, quantity, links }) => [
      reason,
      direction,
      quantity,
      links.locationId,
    ]);
  }

  async places(variantId: string): Promise<Record<string, number>> {
    return Object.fromEntries((await this.locationWorld.book.atPlace(CALLER, [variantId])).get(variantId) ?? []);
  }

  private keptAmong(ids: readonly string[]): ReadonlyMap<string, KeptVariant> {
    const kept = this.variantIds.filter((id) => ids.includes(id));
    return new Map(
      kept.map((variantId) => [
        variantId,
        {
          ...{ variantId, productId: `1${variantId}`, isPack: false, name: `V${variantId}`, sku: `S${variantId}` },
          isRemoved: this.deleted.has(variantId),
        },
      ]),
    );
  }

  private async awayFrom(locationId: string) {
    const away: { variantId: string; sku: string }[] = [];
    for (const variantId of this.variantIds) {
      const places = Object.entries(await this.places(variantId));
      if (places.some(([id, units]) => id !== locationId && units > 0)) away.push({ variantId, sku: `S${variantId}` });
    }
    return away;
  }
}

const itemOf = (variantId: string): StockItem => ({
  id: `7${variantId}`,
  variantId,
  damagedQty: 0,
  shelfCounts: 0,
  lowQuantity: null,
  unitCost: 900,
});
