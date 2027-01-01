import type { SentOrder, TenantScope } from '@cod/shared';
import type { OrderOfParcel } from './doubt.port';

type OpenedOrder = OrderOfParcel & { readonly fulfilmentId: string };

export interface MadeOrder {
  readonly codOrderId: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly fulfilmentId: string;
}

/** Order-ops' way to make an order of a found parcel; every call joins the scope's transaction. */
export interface FoundParcelOrders {
  sentWith(scope: TenantScope, order: OpenedOrder): Promise<SentOrder | null>;
  hasLeftWith(scope: TenantScope, order: OpenedOrder): Promise<boolean>;
  canMake(scope: TenantScope, storeId: string, sent: SentOrder): Promise<boolean>;
  make(
    scope: TenantScope,
    found: {
      readonly originalId: string;
      readonly storeId: string;
      readonly carrierAccountId: string;
      readonly trackingNumber: string;
      readonly originId: string | null;
      readonly sent: SentOrder;
    },
  ): Promise<MadeOrder>;
}
