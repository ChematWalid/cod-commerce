import { FulfilmentPlacer } from '../../application/locations/fulfilment-placer.service';
import { LocationBook } from '../../application/locations/location-book.service';
import { OriginStock } from '../../application/locations/origin-stock';
import type { UnitsAtPlace } from '../../domain/locations/placed-units';
import type { StockLocation } from '../../domain/locations/stock-location';
import type { PlacedMove } from '../../domain/ports/placed-moves.port';
import { wholeCounts } from './bucket-counts';
import { DEPOT, LocationWorld } from './location-world';
import { CALLER } from './stock-world';

const VARIANT = '42';
const FULFILMENT = '31';

export class PlacedWorld {
  readonly locationWorld = new LocationWorld();
  readonly rest = this.locationWorld.opened();
  readonly added: string[] = [];
  moves: PlacedMove[] = [];
  isCounted = true;
  shelfCounts = 0;
  sellsWhenOut = false;
  private readonly book: LocationBook = this.locationWorld.book;
  readonly stock = new OriginStock({
    book: this.book,
    terms: {
      termsOf: (_scope, ids) =>
        Promise.resolve(new Map(ids.map((id) => [id, { isCounted: this.isCounted, sellsWhenOut: this.sellsWhenOut }]))),
    },
  });
  readonly placed = {
    ofFulfilment: () => Promise.resolve(this.moves),
    add: (_store: unknown, movementId: string, places: readonly UnitsAtPlace[]) => {
      this.added.push(...places.map(({ locationId, units }) => `${movementId}: ${String(units)} at ${locationId}`));
      this.moves = this.moves.map((move) =>
        move.movementId === movementId ? { ...move, places: [...move.places, ...places] } : move,
      );
      return Promise.resolve();
    },
    retaken: (_store: unknown, movementId: string, retakenCounts: number) => {
      this.moves = this.moves.map((move) => (move.movementId === movementId ? { ...move, retakenCounts } : move));
      return Promise.resolve();
    },
    isSendingFrom: () => Promise.resolve(false),
  };
  private readonly placer = new FulfilmentPlacer({
    locations: { lock: () => Promise.resolve([...this.locationWorld.locations.values()]) },
    elsewhere: this.locationWorld.unitsElsewhere,
    book: this.book,
    stock: this.stock,
    placed: this.placed,
    items: { countsOf: () => Promise.resolve(wholeCounts(this.shelfCounts)) },
  });

  async depotWith(units: number, change: Partial<StockLocation> = {}): Promise<string> {
    const id = await this.locationWorld.added(DEPOT);
    if (units > 0) await this.book.change(CALLER, VARIANT, id, units);
    this.change(id, change);
    return id;
  }

  change(id: string, change: Partial<StockLocation>): void {
    const location = this.locationWorld.locations.get(id);
    if (location !== undefined) this.locationWorld.locations.set(id, { ...location, ...change });
  }

  inStore(units: number): void {
    this.locationWorld.onHand.set(VARIANT, units);
  }

  sold(units: number, more: Partial<PlacedMove> = {}): void {
    this.moved(units, more);
  }

  cancelled(units: number, more: Partial<PlacedMove> = {}): void {
    this.moved(-units, more);
  }

  take = (originId: string | null, isAtCarrier = false) =>
    this.placer.take(CALLER, FULFILMENT, { originId, isAtCarrier });

  isShortAt = (originId: string | null, units: number, more: { isAtCarrier?: boolean; isOpened?: boolean } = {}) =>
    this.placer.isShortAt(CALLER, {
      originId,
      units: new Map([[VARIANT, units]]),
      isAtCarrier: more.isAtCarrier ?? false,
      fulfilmentId: more.isOpened === true ? FULFILMENT : null,
    });

  async unitsAt(locationId: string): Promise<number> {
    return (await this.book.atPlace(CALLER, [VARIANT])).get(VARIANT)?.get(locationId) ?? 0;
  }

  private moved(units: number, more: Partial<PlacedMove>): void {
    const movementId = String(this.moves.length + 1);
    const figures = { unitCost: 900, shelfCounts: 0, retakenCounts: null, places: [] };
    this.moves = [...this.moves, { movementId, variantId: VARIANT, units, isCounted: true, ...figures, ...more }];
    this.inStore((this.locationWorld.onHand.get(VARIANT) ?? 0) - (more.isCounted === false ? 0 : units));
  }
}
