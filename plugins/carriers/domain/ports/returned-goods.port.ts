import type { TenantScope } from '@cod/shared';

/** One line an exchange gives back: the units coming back, not the units ordered. */
export interface ReturnedGood {
  readonly productId: string | null;
  /** The variant's name today; null for one deleted since. */
  readonly label: string | null;
  readonly quantity: number;
}

/** What exchanges give back. The lines belong to the returns plugin, which registers this at boot (P5.S3, R16). */
export interface ReturnedGoods {
  /**
   * The lines the exchange `exchangeId` takes back from `originalId`; empty when no return of it expects any. `asSent`:
   * also those of a return voided since, to compare with a parcel sent before; never to send one.
   */
  of(
    scope: TenantScope,
    storeId: string,
    orders: { readonly originalId: string; readonly exchangeId: string; readonly asSent?: boolean },
  ): Promise<readonly ReturnedGood[]>;
}
