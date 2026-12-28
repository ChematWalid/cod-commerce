import { NotEnoughOnShelfError } from '../../domain/errors';
import { LocationClosedError, LocationNotFoundError } from '../../domain/locations/errors';
import { type StockLocation, unitsPerLocation } from '../../domain/locations/stock-location';
import { totalAfter } from '../../domain/movement';
import type { LocationPorts } from '../../domain/ports/locations.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';

const theOne = (locations: readonly StockLocation[], matches: (location: StockLocation) => boolean): StockLocation => {
  const location = locations.find(matches);
  if (location === undefined) throw new LocationNotFoundError();
  return location;
};

export interface UnitsMoved {
  readonly variantId: string;
  readonly fromId: string;
  readonly toId: string;
  readonly quantity: number;
}

export class LocationBook {
  constructor(private readonly ports: Pick<LocationPorts, 'locations' | 'elsewhere' | 'levels'>) {}

  async atPlace(
    store: StoreScope,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, ReadonlyMap<string, number>>> {
    const rest = theOne(await this.ports.locations.ofStore(store), ({ holdsRest }) => holdsRest);
    const elsewhere = await this.ports.elsewhere.ofVariants(store, variantIds);
    const levels = await this.ports.levels.levelsOf(store.scope, variantIds);
    return new Map(
      variantIds.map((variantId) => {
        const ofVariant = elsewhere.filter((units) => units.variantId === variantId);
        const quantities = new Map(ofVariant.map(({ locationId, quantity }) => [locationId, quantity]));
        return [variantId, unitsPerLocation(levels.get(variantId)?.onHand ?? 0, rest.id, quantities)];
      }),
    );
  }

  async change(store: StoreScope, variantId: string, locationId: string, delta: number): Promise<void> {
    const locations = await this.ports.locations.lock(store, 'share');
    const { holdsRest, isOpen } = theOne(locations, ({ id }) => id === locationId);
    if (holdsRest) return;
    if (!isOpen) throw new LocationClosedError();
    const quantity = totalAfter(await this.ports.elsewhere.lockedAt(store, variantId, locationId), delta);
    if (quantity < 0) throw new NotEnoughOnShelfError();
    await this.ports.elsewhere.set(store, { variantId, locationId, quantity });
  }

  async move(store: StoreScope, { variantId, fromId, toId, quantity }: UnitsMoved): Promise<void> {
    const locations = await this.ports.locations.lock(store, 'share');
    for (const locationId of [fromId, toId]) theOne(locations, ({ id }) => id === locationId);
    const held = (await this.atPlace(store, [variantId])).get(variantId)?.get(fromId) ?? 0;
    if (held < quantity) throw new NotEnoughOnShelfError();
    await this.change(store, variantId, fromId, -quantity);
    await this.change(store, variantId, toId, quantity);
  }

  async defaultOf(store: StoreScope): Promise<StockLocation> {
    return theOne(await this.ports.locations.lock(store, 'share'), ({ isDefault }) => isDefault);
  }
}
