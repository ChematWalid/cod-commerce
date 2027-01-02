import type { TenantScope } from '@cod/shared';
import type { ParcelOut } from '../locations/parcel-out';
import type { UnitsAtPlace } from '../locations/placed-units';
import type { StoreScope } from './stock-desk.port';

export interface PlacedMove {
  readonly movementId: string;
  readonly variantId: string;
  readonly units: number;
  readonly isCounted: boolean;
  readonly unitCost: number | null;
  readonly shelfCounts: number;
  readonly places: readonly UnitsAtPlace[];
}

export interface ShippingOrder {
  readonly codOrderId: string;
  readonly orderNumber: string | null;
  readonly isAwaitingAnswer: boolean;
  readonly isBeingSent: boolean;
}

export interface PlacedMoves {
  /** Oldest first. */
  ofFulfilment(store: StoreScope, fulfilmentId: string): Promise<readonly PlacedMove[]>;
  add(store: StoreScope, movementId: string, places: readonly UnitsAtPlace[]): Promise<void>;
  ordersShippingFrom(store: StoreScope, locationId: string): Promise<readonly ShippingOrder[]>;
}

export interface VariantTerms {
  readonly isCounted: boolean;
  readonly sellsWhenOut: boolean;
}

export interface VariantTermsReader {
  termsOf(scope: TenantScope, variantIds: readonly string[]): Promise<ReadonlyMap<string, VariantTerms>>;
}

export type OutsByParcel = ReadonlyMap<string, readonly ParcelOut[]>;

export interface ParcelOrigins {
  insert(scope: TenantScope, parcel: RememberedOrigin): Promise<void>;
  of(scope: TenantScope, parcelId: string): Promise<string | null>;
  outsOf(scope: TenantScope, parcelIds: readonly string[]): Promise<OutsByParcel>;
  lockedOutsOf(scope: TenantScope, parcelIds: readonly string[]): Promise<OutsByParcel>;
  lockedOutsOfOrders(scope: TenantScope, codOrderIds: readonly string[]): Promise<OutsByParcel>;
  setOuts(scope: TenantScope, parcelId: string, outs: readonly ParcelOut[]): Promise<void>;
}

export interface RememberedOrigin {
  readonly parcelId: string;
  readonly codOrderId: string;
  readonly storeId: string;
  readonly originId: string;
}
