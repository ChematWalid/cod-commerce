import type { ActivityAction } from '@cod/shared';
import type { LocationState, StockLocation } from '../locations/stock-location';
import type { PlacedMoves } from './placed-moves.port';
import type { CountedShelf, StockCaller, StockRequests, StoreScope, VisibleOrders } from './stock-desk.port';

export type LocationLock = 'share' | 'update';

export interface UnitsAt {
  readonly variantId: string;
  readonly locationId: string;
  readonly quantity: number;
}

export interface StoreLocations {
  ofStore(store: StoreScope): Promise<readonly StockLocation[]>;
  lock(store: StoreScope, mode: LocationLock): Promise<readonly StockLocation[]>;
  insert(store: StoreScope, location: StockLocation): Promise<void>;
  change(store: StoreScope, locationId: string, change: Partial<LocationState>): Promise<void>;
}

export interface UnitsElsewhere {
  ofVariants(store: StoreScope, variantIds: readonly string[]): Promise<readonly UnitsAt[]>;
  isAnyAt(store: StoreScope, locationId: string): Promise<boolean>;
  lockedAt(store: StoreScope, variantId: string, locationId: string): Promise<number>;
  set(store: StoreScope, units: UnitsAt): Promise<void>;
  forget(store: StoreScope, variantId: string): Promise<void>;
}

export interface CountedVariant {
  readonly variantId: string;
  readonly sku: string;
}

export interface UnitsAway {
  countedVariantsAwayFrom(
    store: StoreScope,
    location: Pick<StockLocation, 'id' | 'holdsRest'>,
  ): Promise<readonly CountedVariant[]>;
}

export interface LocationActivity {
  readonly action: ActivityAction;
  readonly locationId: string;
  readonly name: string;
  readonly summary?: string;
  readonly changedFields?: readonly string[];
}

export interface LocationActivityLog {
  recordLocation(caller: StockCaller, activity: LocationActivity): Promise<void>;
}

export interface LocationPorts {
  readonly locations: StoreLocations;
  readonly elsewhere: UnitsElsewhere;
  readonly levels: Pick<CountedShelf, 'levelsOf'>;
  readonly placed: Pick<PlacedMoves, 'ordersShippingFrom'>;
  readonly visibleOrders: VisibleOrders;
  readonly requests: StockRequests;
  readonly activity: LocationActivityLog;
}
