import type { SentOrder, TenantScope } from '@cod/shared';
import type { OrderOfParcel } from './doubt.port';

type OpenedOrder = OrderOfParcel & { readonly fulfilmentId: string };

export interface MadeOrder {
  readonly codOrderId: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly fulfilmentId: string;
  readonly shortVariantIds: readonly string[];
}

export interface FoundParcelOrders {
  lockExchanged(scope: TenantScope, order: OrderOfParcel): Promise<void>;
  sentWith(scope: TenantScope, order: OpenedOrder): Promise<SentOrder | null>;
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
