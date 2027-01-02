import type { SentOrder, TenantScope } from '@cod/shared';
import type { DispatchOrder, OpenedOrder } from './order-dispatch.port';

export interface FoundParcelToOrder {
  readonly originalId: string;
  readonly storeId: string;
  readonly carrierAccountId: string;
  readonly trackingNumber: string;
  readonly originId: string | null;
  readonly sent: SentOrder;
}

export interface FoundParcelOrder {
  readonly codOrderId: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly fulfilmentId: string;
  readonly shortVariantIds: readonly string[];
}

/** Makes the order of a parcel its first order can no longer follow, in the transaction `scope` carries. */
export interface FoundParcelOrdersPort {
  /** Locks the order that `order` exchanges, before any other row; nothing for an order that is no exchange. */
  lockExchanged(scope: TenantScope, order: DispatchOrder): Promise<void>;
  /** Null once the order holds other units than `fulfilmentId` names. */
  sentWith(scope: TenantScope, order: OpenedOrder): Promise<SentOrder | null>;
  /** False when a product of `sent` was deleted since. */
  canMake(scope: TenantScope, storeId: string, sent: SentOrder): Promise<boolean>;
  /** The order is Confirmed and its units have left, whatever the shelf holds. */
  make(scope: TenantScope, found: FoundParcelToOrder): Promise<FoundParcelOrder>;
}

/** An order just made for a parcel that was sent for the exchange `sentForId`. */
export interface FoundExchange {
  readonly storeId: string;
  readonly sentForId: string;
  readonly exchangeId: string;
}

/** Makes `exchangeId` an exchange of the same first order, with the same credit and a return of its own. */
export interface FoundExchanges {
  follow(scope: TenantScope, found: FoundExchange): Promise<void>;
}

export interface FoundExchangeRegistrar {
  register(exchanges: FoundExchanges): void;
}

export const FOUND_PARCEL_ORDERS: unique symbol = Symbol('FoundParcelOrdersPort');
