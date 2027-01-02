/** The account a carrier's product is made in, and the store whose order asks for it. */
export interface CarrierProductOwner {
  readonly storeId: string;
  readonly accountId: string;
}

/** The same, with the login the product was made with. */
export interface CarrierProductMaker extends CarrierProductOwner {
  readonly loginStamp: string | undefined;
}

/**
 * The ids a carrier gave our variants, for one that wants its own product per order line. An id is valid in one account
 * only. Null: the store is not served, or the account is not its business's, so nothing may be sent for it.
 */
export interface CarrierProducts {
  /** The carrier's id by variant id; a variant that has none is left out. */
  idsOf(owner: CarrierProductOwner, variantIds: readonly string[]): Promise<ReadonlyMap<string, string> | null>;
  /**
   * Keeps the id of a variant and answers the one to use: the first, when two parcels made one at once. An id made with
   * a login that changed since is answered but not kept.
   */
  save(maker: CarrierProductMaker, variantId: string, carrierProductId: string): Promise<string | null>;
}
