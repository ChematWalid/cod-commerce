import type { ShippingPriceSource } from '@cod/shared';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { searchTextOf } from '../domain/cod-order-record';
import type { CodOrderEditItem, CodOrderRow } from '../domain/rows';
import type { CodOrderEntity } from './cod-order.entity';

/**
 * The `cod_order` columns an order edit rewrites (D4310): the totals and offers the engine re-priced, the buyer and the
 * delivery as edited. `itemCount` and `searchText` follow from these and the lines.
 */
export type CodOrderEditFields = Pick<
  CodOrderRow,
  | 'total'
  | 'discountTotal'
  | 'hasDiscount'
  | 'offerIds'
  | 'appliedOffers'
  | 'buyerOrdersBefore'
  | 'wilayaCode'
  | 'communeOns'
  | 'deliveryType'
  | 'phoneE164'
  | 'customerName'
  | 'address'
  | 'buyerNote'
> & { readonly shippingPriceSource: ShippingPriceSource };

/**
 * The column changes of an edit, named one by one so a wider object passed as `fields` writes nothing else. Null `items`
 * leave the lines and their count alone.
 */
export function editPatchOf(
  orderNumber: string | null,
  fields: CodOrderEditFields,
  items: readonly CodOrderEditItem[] | null,
  productNames: readonly string[],
): QueryDeepPartialEntity<CodOrderEntity> {
  const { total, discountTotal, hasDiscount, buyerOrdersBefore, shippingPriceSource } = fields;
  const { wilayaCode, communeOns, deliveryType, phoneE164, customerName, address, buyerNote } = fields;
  return {
    total,
    discountTotal,
    hasDiscount,
    buyerOrdersBefore,
    shippingPriceSource,
    wilayaCode,
    communeOns,
    deliveryType,
    phoneE164,
    customerName,
    address,
    buyerNote,
    offerIds: [...fields.offerIds],
    appliedOffers: [...fields.appliedOffers],
    ...(items === null ? {} : { itemCount: items.reduce((sum, item) => sum + item.quantity, 0) }),
    searchText: searchTextOf({ orderNumber, customerName, phoneE164, productNames }),
  };
}
