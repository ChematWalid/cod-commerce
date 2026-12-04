import type { Attribution, StoreId, TenantScope } from '@cod/shared';

/** One past order of a store as the rule backtest weighs it (D4606). */
export interface OrderSample {
  readonly customerName: string;
  readonly address: string | null;
  readonly phoneE164: string;
  readonly wilayaCode: string;
  readonly itemCount: number;
  /** `stopdesk` or `home`. */
  readonly deliveryType: string;
  readonly attribution: Attribution | null;
  readonly formMs: number | null;
  readonly deviceId: string | null;
  /** The order's status as the order intake names it (`Confirmed`, `Cancelled`...). */
  readonly status: string;
  readonly createdAt: Date;
}

/** A store's recent orders (D4606): only the scope's business and the named store, never another's. */
export interface OrderSamplesPort {
  /** The store's newest `limit` orders created at or after `since`. */
  recent(scope: TenantScope, storeId: StoreId, since: Date, limit: number): Promise<readonly OrderSample[]>;
}

/** Injection token of the {@link OrderSamplesPort}. */
export const ORDER_SAMPLES: unique symbol = Symbol('OrderSamplesPort');
