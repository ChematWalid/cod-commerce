import type { SentOrder, TenantScope } from '@cod/shared';
import type { OpenedOrder } from './order-dispatch.port';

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
}

/** Makes the order of a parcel its first order can no longer follow, in the transaction `scope` carries. */
export interface FoundParcelOrdersPort {
  /** Null once the order holds other units than `fulfilmentId` names, and for an exchange. */
  sentWith(scope: TenantScope, order: OpenedOrder): Promise<SentOrder | null>;
  /** Whether the order itself left with `fulfilmentId`, as when an administrator moved it by hand. */
  hasLeftWith(scope: TenantScope, order: OpenedOrder): Promise<boolean>;
  /** False when a product of `sent` was deleted since. */
  canMake(scope: TenantScope, storeId: string, sent: SentOrder): Promise<boolean>;
  /** The order is Confirmed and its units have left, whatever the shelf holds. */
  make(scope: TenantScope, found: FoundParcelToOrder): Promise<FoundParcelOrder>;
}

export const FOUND_PARCEL_ORDERS: unique symbol = Symbol('FoundParcelOrdersPort');
