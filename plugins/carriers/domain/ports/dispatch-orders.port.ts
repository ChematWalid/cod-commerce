import type { CodOrderState, ParcelInput, TenantScope } from '@cod/shared';

/** Units of one variant in an order to dispatch. */
export interface DispatchGoods {
  readonly variantId: string;
  readonly productId: string | null;
  /** The variant's name today, or null once it is gone. */
  readonly label: string | null;
  readonly quantity: number;
}

/** One line of an order to dispatch. */
export interface DispatchOrderItem extends DispatchGoods {
  /** The products of a pack, for the whole line; empty for any other line. */
  readonly components: readonly DispatchGoods[];
}

/** An order as a dispatch reads it: every buyer value is `cod_order`'s (#509). */
export interface DispatchOrderFacts extends Pick<ParcelInput, 'recipient' | 'deliveryType' | 'collect'> {
  readonly id: string;
  /** The Vendure order. */
  readonly orderId: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  readonly status: CodOrderState;
  readonly carrierAccountId: string | null;
  readonly assigneeId: string | null;
  readonly buyerNote: string | null;
  /**
   * The order it exchanges, whether it is that order's latest exchange, and what its own goods are worth after
   * discounts, without delivery; null for an ordinary order (P5.S3).
   */
  readonly exchange: { readonly originalId: string; readonly isCurrent: boolean; readonly goodsValue: number } | null;
  readonly items: readonly DispatchOrderItem[];
}

/** Where an order is and whose it is: what decides who reaches it. */
export type OrderPlace = Pick<DispatchOrderFacts, 'id' | 'storeId' | 'assigneeId'>;

/** The business's orders, owned by order intake. An id in no store of `storeIds` is left out. */
export interface DispatchOrders {
  /** By ascending id; with `lock` their rows stay locked until the scope's transaction ends. */
  findForDispatch(
    scope: TenantScope,
    storeIds: readonly string[],
    ids: readonly string[],
    options?: { readonly lock?: boolean },
  ): Promise<readonly DispatchOrderFacts[]>;
  placesOf(scope: TenantScope, storeIds: readonly string[], ids: readonly string[]): Promise<readonly OrderPlace[]>;
}

/** What a parcel says of one product. */
export interface ProductFacts {
  readonly allowParcelOpening: boolean;
  readonly nameInDelivery: string | null;
  readonly weightGrams: number | null;
}

/** The store's products, owned by the catalog. */
export interface ParcelProducts {
  /** By product id; a product the store no longer has is left out. */
  of(scope: TenantScope, storeId: string, productIds: readonly string[]): Promise<ReadonlyMap<string, ProductFacts>>;
}

/** The wilayas and communes there are. */
export interface Places {
  check(wilayaCode: string, communeOns: number): Promise<{ readonly wilaya: boolean; readonly commune: boolean }>;
}
