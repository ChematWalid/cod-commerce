import { unitsPerVariant } from '@cod/shared';
import { NotEnoughOnShelfError } from '../../domain/errors';
import {
  changesBetween,
  netPerPlace,
  type PlaceUnits,
  rowsOf,
  splitAtOrigin,
  takenBack,
  type UnitsAtPlace,
  variantsLackedAt,
} from '../../domain/locations/placed-units';
import { type StorePlaces, storePlacesOf } from '../../domain/locations/store-places';
import type { StoreLocations, UnitsElsewhere } from '../../domain/ports/locations.port';
import type { PlacedMove, PlacedMoves } from '../../domain/ports/placed-moves.port';
import type { StockItems } from '../../domain/ports/movement-recorder.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import type { LocationBook } from './location-book.service';
import type { OriginStock } from './origin-stock';

export interface FulfilmentPlacerPorts {
  readonly locations: Pick<StoreLocations, 'lock'>;
  readonly elsewhere: Pick<UnitsElsewhere, 'lockedAt'>;
  readonly book: Pick<LocationBook, 'change'>;
  readonly stock: Pick<OriginStock, 'of'>;
  readonly placed: Pick<PlacedMoves, 'ofFulfilment' | 'add' | 'retaken'>;
  readonly items: Pick<StockItems, 'countsOf'>;
}

interface NamedOrigin {
  readonly originId: string | null;
  readonly isAtCarrier: boolean;
}

interface GoodsAsked extends NamedOrigin {
  readonly units: ReadonlyMap<string, number>;
  readonly fulfilmentId: string | null;
}

interface Taking {
  readonly places: StorePlaces;
  readonly originId: string;
}

const isSale = ({ units }: PlacedMove): boolean => units > 0;

const heldBy = (moves: readonly PlacedMove[], { restId }: StorePlaces): ReadonlyMap<string, PlaceUnits> => {
  const counted = moves.filter(({ isCounted }) => isCounted);
  const placesOf = ({ places, units }: PlacedMove) => (places.length > 0 ? places : [{ locationId: restId, units }]);
  return new Map(
    counted.map(({ variantId }) => [
      variantId,
      netPerPlace(counted.filter((move) => move.variantId === variantId).flatMap(placesOf)),
    ]),
  );
};

/** Splits the units of a fulfilment over the store's locations, under the stock lock of their variants. */
export class FulfilmentPlacer {
  constructor(private readonly ports: FulfilmentPlacerPorts) {}

  async isShortAt(store: StoreScope, { originId, isAtCarrier, units, fulfilmentId }: GoodsAsked): Promise<boolean> {
    if (isAtCarrier) return false;
    const places = storePlacesOf(await this.ports.locations.lock(store, 'share'));
    const moves = fulfilmentId === null ? [] : await this.ports.placed.ofFulfilment(store, fulfilmentId);
    return this.lacks(store, { places, originId: places.openOrDefault(originId) }, units, moves);
  }

  async take(store: StoreScope, fulfilmentId: string, { originId, isAtCarrier }: NamedOrigin): Promise<void> {
    const moves = await this.ports.placed.ofFulfilment(store, fulfilmentId);
    if (!moves.some(({ isCounted }) => isCounted)) return;
    const places = storePlacesOf(await this.ports.locations.lock(store, 'share'));
    if (!moves.every(isSale)) {
      for (const variantId of new Set(moves.map((move) => move.variantId))) {
        const ofVariant = moves.filter((move) => move.variantId === variantId);
        await this.putBack(store, ofVariant, places);
      }
      return;
    }
    const taking = { places, originId: places.openOrDefault(originId) };
    const sales = moves.filter(({ isCounted }) => isCounted);
    const units = unitsPerVariant(sales.map(({ variantId, units: quantity }) => ({ variantId, quantity })));
    if (!isAtCarrier && (await this.lacks(store, taking, units, sales))) throw new NotEnoughOnShelfError();
    for (const sale of sales) await this.takeSale(store, sale, taking);
    for (const sale of sales.filter(({ places: taken }) => taken.length > 0)) await this.retake(store, sale);
  }

  private async retake(store: StoreScope, { movementId, variantId }: PlacedMove): Promise<void> {
    const counts = await this.ports.items.countsOf(store.scope, { storeId: store.storeId, variantId });
    await this.ports.placed.retaken(store, movementId, counts?.shelf ?? 0);
  }

  private async lacks(
    store: StoreScope,
    { places, originId }: Taking,
    units: ReadonlyMap<string, number>,
    moves: readonly PlacedMove[],
  ): Promise<boolean> {
    const stock = await this.ports.stock.of(store, units.keys());
    return variantsLackedAt(stock, { originId, units, held: heldBy(moves, places) }).length > 0;
  }

  private async takeSale(store: StoreScope, sale: PlacedMove, { places, originId }: Taking): Promise<void> {
    const { restId } = places;
    const now = netPerPlace(sale.places);
    const left = originId === restId ? 0 : await this.ports.elsewhere.lockedAt(store, sale.variantId, originId);
    const atOrigin = left + (now.get(originId) ?? 0);
    await this.place(store, sale, changesBetween(now, splitAtOrigin(sale.units, { originId, atOrigin, restId })));
  }

  private async putBack(store: StoreScope, moves: readonly PlacedMove[], places: StorePlaces): Promise<void> {
    const countedSales = moves.filter((move) => isSale(move) && move.isCounted);
    const leftBeforeLocations = countedSales.length > 0 && countedSales.every((sale) => sale.places.length === 0);
    if (leftBeforeLocations) return;
    let out = netPerPlace(moves.flatMap((move) => move.places));
    for (const back of moves.filter((move) => !isSale(move) && move.isCounted && move.places.length === 0)) {
      const taken = rowsOf(takenBack(-back.units, out, places.defaultId));
      out = netPerPlace([...rowsOf(out), ...taken]);
      const toOpen = taken.map(({ locationId, units }) => ({ locationId: places.openOrDefault(locationId), units }));
      await this.place(store, back, rowsOf(netPerPlace(toOpen)));
    }
  }

  private async place(store: StoreScope, move: PlacedMove, rows: readonly UnitsAtPlace[]): Promise<void> {
    if (rows.length === 0) return;
    for (const { locationId, units } of rows) await this.ports.book.change(store, move.variantId, locationId, -units);
    await this.ports.placed.add(store, move.movementId, rows);
  }
}
