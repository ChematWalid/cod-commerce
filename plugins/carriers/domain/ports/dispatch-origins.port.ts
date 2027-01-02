import type { DispatchOriginView, ReroutedUnits, TenantScope, UnitsAtLocation } from '@cod/shared';
import type { ParcelRecord } from '../parcel';
import type { StockOrder } from './stock-availability.port';

export type OrderOrigin =
  | { readonly kind: 'from'; readonly originId: string }
  | { readonly kind: 'locationShort'; readonly unitsAt: readonly UnitsAtLocation[] };

/** By order id, or why the location a request named serves none of its orders. */
export type OriginsFound = ReadonlyMap<string, OrderOrigin> | 'unknownLocation' | 'locationUnavailable';

export interface ParcelOrigin {
  readonly parcelId: string;
  readonly codOrderId: string;
  readonly storeId: string;
  readonly originId: string;
}

export interface TakenBackParcel {
  readonly storeId: string;
  readonly fulfilmentId: string;
}

export interface ParcelOutWith {
  readonly parcelId: string;
  readonly storeId: string;
  readonly fulfilmentId: string;
}

export interface ParcelBeside {
  readonly parcelId: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly originId: string | null;
  readonly otherParcelIds: readonly string[];
}

export interface FoundParcelUnits extends ParcelBeside {
  readonly fulfilmentId: string;
}

/** The stock locations parcels leave from; every call joins the scope's transaction. */
export interface DispatchOrigins {
  resolve(scope: TenantScope, orders: readonly StockOrder[], requested: string | undefined): Promise<OriginsFound>;
  remember(scope: TenantScope, parcels: readonly ParcelOrigin[]): Promise<void>;
  /** The store's default once the remembered location closed; null for a parcel nobody remembered. */
  originOf(scope: TenantScope, parcel: Pick<ParcelRecord, 'id' | 'storeId'>): Promise<string | null>;
  wentOut(scope: TenantScope, parcel: ParcelOutWith): Promise<void>;
  /** Gives the shelf back the units of `fulfilmentId` that the last count left out, and names their variants. */
  keepCounted(scope: TenantScope, found: FoundParcelUnits): Promise<readonly string[]>;
  /** Takes the units off the shelf that the last count found there while the books had them with the parcel. */
  neverLeft(scope: TenantScope, parcel: ParcelBeside): Promise<void>;
  openAt(scope: TenantScope, storeIds: readonly string[]): Promise<ReadonlyMap<string, readonly DispatchOriginView[]>>;
  reroutedOf(scope: TenantScope, parcel: TakenBackParcel): Promise<ReroutedUnits | null>;
}

/** The stores whose stock locations, and whose units there, a member may see. */
export interface LocationSight {
  readonly locations: ReadonlySet<string>;
  readonly units: ReadonlySet<string>;
}
