import { collectionTag, deliveryTag, productTag, storeTag } from '@cod/shared';

/** What an outbox event changed on a storefront, as the revalidation sees it: ids only, each well formed. */
export type RevalidationTarget =
  | { readonly kind: 'product'; readonly storeId: string; readonly productId: string }
  | { readonly kind: 'collection'; readonly storeId: string; readonly collectionId: string }
  | { readonly kind: 'store' | 'lists' | 'delivery'; readonly storeId: string };

/**
 * The storefront cache tags a change expires (ADR 0006). A product change expires its page alone: the lists are read
 * from the projection, which tells when its rows are written. `store:<id>` is on every list, collection and search page.
 */
export function revalidationTagsOf(target: RevalidationTarget): readonly string[] {
  const store = storeTag(target.storeId);
  if (target.kind === 'product') return [productTag(target.productId)];
  if (target.kind === 'collection') return [collectionTag(target.collectionId), store];
  if (target.kind === 'delivery') return [deliveryTag(target.storeId)];
  return [store];
}
