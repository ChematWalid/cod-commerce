import type { BusinessFixture, StoreFixture } from './two-businesses';

type Query = (statement: string, parameters: readonly unknown[]) => Promise<unknown>;

/** One place of a test pack: `variantIds` become variants of one product; one alone is pinned, more are a choice. */
export interface PackPlaceFixture {
  readonly variantIds: readonly string[];
  readonly quantity: number;
}

/** Makes the product of `packVariantId` a pack of `places` in `store`, for a suite without the pack editor. */
export async function makePack(
  query: Query,
  { business, store, packVariantId }: { business: BusinessFixture; store: StoreFixture; packVariantId: string },
  places: readonly PackPlaceFixture[],
): Promise<void> {
  await query(
    `UPDATE product SET "customFieldsType" = 'pack' WHERE id = (SELECT "productId" FROM product_variant WHERE id = $1)`,
    [packVariantId],
  );
  await query(
    `UPDATE catalog_product_settings SET "allowOutOfStockOrders" = NULL
      WHERE "productId" = (SELECT "productId" FROM product_variant WHERE id = $1)`,
    [packVariantId],
  );
  for (const [position, { variantIds, quantity }] of places.entries()) {
    const [first] = variantIds;
    await query(
      `UPDATE product_variant SET "productId" = (SELECT "productId" FROM product_variant WHERE id = $1)
        WHERE id = ANY($2::int[])`,
      [first, variantIds],
    );
    await query(
      `INSERT INTO catalog_pack_option
         ("businessId", "storeId", "packVariantId", "position", "packProductId", "productId", "variantId", "quantity")
       SELECT $1, $2, pack.id, $4, pack."productId", held."productId", $6, $7
         FROM product_variant pack, product_variant held WHERE pack.id = $3 AND held.id = $5`,
      [business.businessId, store.id, packVariantId, position, first, variantIds.length === 1 ? first : null, quantity],
    );
  }
}
