import { NotEnoughOnShelfError } from '../../domain/errors';
import { LocationClosedError, LocationNotFoundError } from '../../domain/locations/errors';
import { netPerPlace, type PlaceUnits } from '../../domain/locations/placed-units';
import { type StockLocation, unitsPerLocation } from '../../domain/locations/stock-location';
import { totalAfter } from '../../domain/movement';
import type { LocationPorts } from '../../domain/ports/locations.port';
import type { StockPlaces, StoreScope } from '../../domain/ports/stock-desk.port';

const theOne = (locations: readonly StockLocation[], matches: (location: StockLocation) => boolean): StockLocation => {
  const location = locations.find(matches);
  if (location === undefined) throw new LocationNotFoundError();
  return location;
};

const theNamed = (locations: readonly StockLocation[], locationId: string | undefined): StockLocation =>
  theOne(locations, ({ id, isDefault }) => (locationId === undefined ? isDefault : id === locationId));

export interface UnitsMoved {
  readonly variantId: string;
  readonly fromId: string;
  readonly toId: string;
  readonly quantity: number;
}

export interface LockedPlaces {
  readonly locations: readonly StockLocation[];
  readonly units: ReadonlyMap<string, PlaceUnits>;
}

const changesOf = (moves: readonly UnitsMoved[]): PlaceUnits =>
  netPerPlace(
    moves.flatMap(({ fromId, toId, quantity }) => [
      { locationId: fromId, units: -quantity },
      { locationId: toId, units: quantity },
    ]),
  );

export class LocationBook implements StockPlaces {
  constructor(private readonly ports: Pick<LocationPorts, 'locations' | 'elsewhere' | 'levels'>) {}

  async atPlace(store: StoreScope, variantIds: readonly string[]): Promise<ReadonlyMap<string, PlaceUnits>> {
    return this.unitsIn(await this.ports.locations.ofStore(store), store, variantIds);
  }

  async lockPlaces(store: StoreScope, variantIds: readonly string[]): Promise<LockedPlaces> {
    const locations = await this.ports.locations.lock(store, 'share');
    return { locations, units: await this.unitsIn(locations, store, variantIds) };
  }

  private async unitsIn(
    locations: readonly StockLocation[],
    store: StoreScope,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, PlaceUnits>> {
    const rest = theOne(locations, ({ holdsRest }) => holdsRest);
    const elsewhere = new Map<string, Map<string, number>>();
    for (const { variantId, locationId, quantity } of await this.ports.elsewhere.ofVariants(store, variantIds)) {
      const ofVariant = elsewhere.get(variantId) ?? new Map<string, number>();
      elsewhere.set(variantId, ofVariant.set(locationId, quantity));
    }
    const levels = await this.ports.levels.levelsOf(store.scope, variantIds);
    return new Map(
      variantIds.map((variantId) => [
        variantId,
        unitsPerLocation(levels.get(variantId)?.onHand ?? 0, rest.id, elsewhere.get(variantId) ?? new Map()),
      ]),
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

  async move(store: StoreScope, { locations, units }: LockedPlaces, moves: readonly UnitsMoved[]): Promise<void> {
    const named = new Set(moves.flatMap(({ fromId, toId }) => [fromId, toId]));
    for (const locationId of named) theOne(locations, ({ id }) => id === locationId);
    for (const variantId of new Set(moves.map((move) => move.variantId))) {
      const held = units.get(variantId);
      for (const [locationId, delta] of changesOf(moves.filter((move) => move.variantId === variantId))) {
        const { holdsRest, isOpen } = theOne(locations, ({ id }) => id === locationId);
        const quantity = totalAfter(held?.get(locationId) ?? 0, delta);
        if (delta < 0 && quantity < 0) throw new NotEnoughOnShelfError();
        if (holdsRest) continue;
        if (!isOpen) throw new LocationClosedError();
        await this.ports.elsewhere.set(store, { variantId, locationId, quantity });
      }
    }
  }

  async openAt(store: StoreScope, locationId?: string): Promise<StockLocation> {
    const location = theNamed(await this.ports.locations.lock(store, 'share'), locationId);
    if (!location.isOpen) throw new LocationClosedError();
    return location;
  }

  async unitsAt(
    store: StoreScope,
    variantIds: readonly string[],
    locationId?: string,
  ): Promise<ReadonlyMap<string, number>> {
    const locations = await this.ports.locations.ofStore(store);
    const { id } = theNamed(locations, locationId);
    const units = await this.unitsIn(locations, store, variantIds);
    return new Map(variantIds.map((variantId) => [variantId, units.get(variantId)?.get(id) ?? 0]));
  }

  async openLocations(store: StoreScope): Promise<readonly StockLocation[]> {
    return (await this.ports.locations.ofStore(store)).filter(({ isOpen }) => isOpen);
  }

  forget(store: StoreScope, variantId: string): Promise<void> {
    return this.ports.elsewhere.forget(store, variantId);
  }
}
