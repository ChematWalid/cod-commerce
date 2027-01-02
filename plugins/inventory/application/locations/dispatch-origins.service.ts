import type { UnitsBackOutcome } from '@cod/plugin-carriers';
import {
  type CountedSinceView,
  type DispatchOriginView,
  goodsToPackOf,
  type ReroutedUnits,
  type TenantScope,
  type UnitsAtLocation,
  unitsPerVariant,
} from '@cod/shared';
import { netPerPlace, type PlacedStock, reroutedIn, variantsLackedAt } from '../../domain/locations/placed-units';
import type { StockLocation } from '../../domain/locations/stock-location';
import { storePlacesOf } from '../../domain/locations/store-places';
import type { StoreLocations } from '../../domain/ports/locations.port';
import type { ParcelOrigins, PlacedMoves, RememberedOrigin } from '../../domain/ports/placed-moves.port';
import type { FoundUnits, GoneUnitsOfParcel, ParcelOutWith } from './found-units.service';
import type { OriginStock } from './origin-stock';
import type { FoundUnitsOfParcel } from './parcel-units';
import type { BackUnitsOfParcel, UnitsBack } from './units-back.service';

export interface DispatchOriginsPorts {
  readonly locations: Pick<StoreLocations, 'lock' | 'ofStore'>;
  readonly stock: Pick<OriginStock, 'of'>;
  readonly placed: Pick<PlacedMoves, 'ofFulfilment'>;
  readonly origins: Pick<ParcelOrigins, 'insert' | 'of'>;
  readonly found: Pick<FoundUnits, 'keepCounted' | 'wentOut' | 'goneForGood'>;
  readonly back: Pick<UnitsBack, 'countedSince' | 'backOnShelf'>;
}

interface OrderGoods {
  readonly variantId: string;
  readonly label: string | null;
  readonly quantity: number;
}

interface OrderItem extends OrderGoods {
  readonly components: readonly OrderGoods[];
}

interface OrderToSend {
  readonly id: string;
  readonly storeId: string;
  readonly items: readonly OrderItem[];
}

type OrderOrigin =
  | { readonly kind: 'from'; readonly originId: string }
  | { readonly kind: 'locationShort'; readonly unitsAt: readonly UnitsAtLocation[] };
type Refusal = 'unknownLocation' | 'locationUnavailable';

const goodsOf = ({ items }: OrderToSend): readonly OrderGoods[] =>
  items.flatMap((item) => goodsToPackOf<OrderGoods>(item));

const canShip = ({ isOpen, shipsFromHere }: StockLocation): boolean => isOpen && shipsFromHere;

function originAmong(locations: readonly StockLocation[], requested: string | undefined): StockLocation | Refusal {
  const origin = locations.find(({ id, isDefault }) => (requested === undefined ? isDefault : id === requested));
  if (origin === undefined) return 'unknownLocation';
  return canShip(origin) ? origin : 'locationUnavailable';
}

function originOfOrder(
  order: OrderToSend,
  origin: StockLocation,
  stock: PlacedStock,
  locations: readonly StockLocation[],
): OrderOrigin {
  const goods = goodsOf(order);
  const units = unitsPerVariant(goods);
  const lacked = variantsLackedAt(stock, { originId: origin.id, units, held: new Map() });
  if (lacked.length === 0) return { kind: 'from', originId: origin.id };
  const unitsAt = lacked.flatMap((variantId) => {
    const item = goods.find((candidate) => candidate.variantId === variantId)?.label ?? null;
    return locations.flatMap(({ id, name: location }) => {
      const quantity = stock.atPlace.get(variantId)?.get(id) ?? 0;
      return quantity > 0 ? [{ item, location, quantity }] : [];
    });
  });
  return { kind: 'locationShort', unitsAt };
}

/** Where the parcels of a dispatch request leave from; carriers asks through its own port. */
export class DispatchOriginsService {
  constructor(private readonly ports: DispatchOriginsPorts) {}

  async resolve(
    scope: TenantScope,
    orders: readonly OrderToSend[],
    requested: string | undefined,
  ): Promise<ReadonlyMap<string, OrderOrigin> | Refusal> {
    const found = new Map<string, OrderOrigin>();
    for (const storeId of new Set(orders.map((order) => order.storeId))) {
      const store = { scope, storeId };
      const locations = await this.ports.locations.lock(store, 'share');
      const origin = originAmong(locations, requested);
      if (typeof origin === 'string') return origin;
      const ofStore = orders.filter((order) => order.storeId === storeId);
      const variantIds = ofStore.flatMap(goodsOf).map(({ variantId }) => variantId);
      const stock = await this.ports.stock.of(store, variantIds);
      for (const order of ofStore) found.set(order.id, originOfOrder(order, origin, stock, locations));
    }
    return found;
  }

  async remember(scope: TenantScope, parcels: readonly RememberedOrigin[]): Promise<void> {
    for (const parcel of parcels) await this.ports.origins.insert(scope, parcel);
  }

  async originOf(
    scope: TenantScope,
    { id, storeId }: { readonly id: string; readonly storeId: string },
  ): Promise<string | null> {
    const rememberedId = await this.ports.origins.of(scope, id);
    if (rememberedId === null) return null;
    return storePlacesOf(await this.ports.locations.ofStore({ scope, storeId })).openOrDefault(rememberedId);
  }

  wentOut(scope: TenantScope, parcel: ParcelOutWith): Promise<void> {
    return this.ports.found.wentOut(scope, parcel);
  }

  keepCounted(scope: TenantScope, parcel: FoundUnitsOfParcel): Promise<readonly string[]> {
    return this.ports.found.keepCounted(scope, parcel);
  }

  goneForGood(scope: TenantScope, parcel: GoneUnitsOfParcel): Promise<void> {
    return this.ports.found.goneForGood(scope, parcel);
  }

  countedSince(scope: TenantScope, parcel: FoundUnitsOfParcel): Promise<readonly CountedSinceView[]> {
    return this.ports.back.countedSince(scope, parcel);
  }

  backOnShelf(scope: TenantScope, parcel: BackUnitsOfParcel): Promise<UnitsBackOutcome> {
    return this.ports.back.backOnShelf(scope, parcel);
  }

  async openAt(
    scope: TenantScope,
    storeIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly DispatchOriginView[]>> {
    const views = new Map<string, readonly DispatchOriginView[]>();
    for (const storeId of storeIds) {
      const open = (await this.ports.locations.ofStore({ scope, storeId })).filter(canShip);
      views.set(
        storeId,
        open.map(({ id, name, isDefault }) => ({ id, name, isDefault })),
      );
    }
    return views;
  }

  async reroutedOf(
    scope: TenantScope,
    { storeId, fulfilmentId }: { readonly storeId: string; readonly fulfilmentId: string },
  ): Promise<ReroutedUnits | null> {
    const store = { scope, storeId };
    const moves = await this.ports.placed.ofFulfilment(store, fulfilmentId);
    const rerouted = reroutedIn(netPerPlace(moves.flatMap(({ places }) => places)));
    if (rerouted === null) return null;
    const names = new Map((await this.ports.locations.ofStore(store)).map(({ id, name }) => [id, name]));
    return {
      closedLocation: names.get(rerouted.closedId) ?? '',
      location: names.get(rerouted.locationId) ?? '',
    };
  }
}
