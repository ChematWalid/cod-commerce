import type { BusinessFixture } from '@cod/testing';
import type { INestApplicationContext } from '@nestjs/common';
import { COD_ORDER_STATUSES } from '../../domain/constants';
import { sqlOf } from './order-mechanics-kit';

/** Two assignees' administrator ids (no foreign key: `assigneeId` names a Vendure administrator by id). */
export const AGENT_X = '900001';
export const AGENT_Y = '900002';
export const OFFER = '7001';
export const CODED_OFFER = '7002';
export const PROMO_CODE = 'SUMMER10';
export const CUSTOM_STATUS = '6001';
export const VARIANTS = ['8000', '8001', '8002', '8003', '8004'] as const;
export const PRODUCTS = ['8100', '8101'] as const;
/** The phone the two duplicate twins share. */
const TWIN_PHONE = '+213555999999';

const WILAYAS = ['16', '31', '01', '09'] as const;
const DELIVERY_TYPES = ['home', 'stopdesk'] as const;
const ITEM_COUNTS = 4;
const BASE_MS = Date.parse('2026-11-20T08:00:00.000Z');
const MINUTE_MS = 60_000;

/** A `cod_order` row of the filter suite, with the one line it plants. */
export interface FilterSeed {
  readonly id: string;
  readonly businessId: string;
  readonly storeId: string;
  /** UTC ISO text to the microsecond; pairs share one instant, so `id` breaks the tie. */
  readonly createdAt: string;
  readonly status: string;
  readonly assigneeId: string | null;
  readonly wilayaCode: string;
  readonly deliveryType: string;
  readonly itemCount: number;
  readonly hasDiscount: boolean;
  readonly offerIds: readonly string[];
  readonly promoCode: string | null;
  readonly customStatusId: string | null;
  readonly variantId: string;
  readonly productId: string;
  readonly phone: string;
  /** One of the two pending twins of the same phone and variant (D4512). */
  readonly isTwin: boolean;
}

const pick = <T>(values: readonly T[], index: number): T => values[index % values.length] as T;

function seedAt(business: BusinessFixture, firstId: number, index: number): FilterSeed {
  const variantIndex = index % VARIANTS.length;
  const isTwin = index < 2;
  return {
    id: String(firstId + index),
    businessId: business.businessId,
    storeId: isTwin ? business.stores[0].id : pick(business.stores, index).id,
    createdAt: new Date(BASE_MS + Math.floor(index / 2) * MINUTE_MS).toISOString().replace('Z', '000Z'),
    status: isTwin ? 'Pending' : pick(COD_ORDER_STATUSES, index),
    assigneeId: pick([null, AGENT_X, AGENT_Y], index),
    wilayaCode: pick(WILAYAS, index),
    deliveryType: pick(DELIVERY_TYPES, Math.floor(index / 3)),
    itemCount: 1 + (index % ITEM_COUNTS),
    hasDiscount: index % 5 === 0,
    offerIds: index % 6 === 0 ? [OFFER] : [],
    promoCode: index % 7 === 0 ? PROMO_CODE : null,
    customStatusId: index % 8 === 0 ? CUSTOM_STATUS : null,
    variantId: isTwin ? VARIANTS[0] : (VARIANTS[variantIndex] ?? VARIANTS[0]),
    productId: variantIndex < 3 ? PRODUCTS[0] : PRODUCTS[1],
    phone: isTwin ? TWIN_PHONE : `+2135550${String(firstId + index).slice(-5)}`,
    isTwin,
  };
}

/** `count` rows of `business` with every filtered column varied; the first two are duplicate twins. */
export const filterSeedsOf = (business: BusinessFixture, firstId: number, count: number): FilterSeed[] =>
  Array.from({ length: count }, (_, index) => seedAt(business, firstId, index));

/** Plants `seed` and its line by SQL (test files are outside the data access gate). */
export async function plantFilterSeed(app: INestApplicationContext, seed: FilterSeed): Promise<void> {
  const sql = sqlOf(app);
  const applied = seed.promoCode === null ? [] : [{ offerId: CODED_OFFER, code: seed.promoCode }];
  await sql(
    `INSERT INTO cod_order ("id", "businessId", "storeId", "orderId", "orderNumber", "status", "assigneeId",
       "wilayaCode", "communeOns", "deliveryType", "phoneE164", "customerName", "itemCount", "total",
       "discountTotal", "hasDiscount", "offerIds", "source", "channel", "signals", "lastStatusAt", "createdAt",
       "statusSince", "searchText", "quoteHash", "buyerOrdersBefore", "appliedOffers", "customStatusId")
     VALUES ($1, $2, $3, $17, $15, $4, $5, $6, 1601, $7, $8, 'Buyer', $9, 9100, 0, $10, $11,
       'storefront', 'storefront', '{}', $12, $12, $12, 'buyer', $16, 0, $13, $14)`,
    [
      seed.id,
      seed.businessId,
      seed.storeId,
      seed.status,
      seed.assigneeId,
      seed.wilayaCode,
      seed.deliveryType,
      seed.phone,
      seed.itemCount,
      seed.hasDiscount,
      seed.offerIds,
      seed.createdAt,
      JSON.stringify(applied),
      seed.customStatusId,
      `#${seed.id.padStart(8, '0')}`,
      seed.id.padStart(64, '0'),
      seed.id,
    ],
  );
  await sql(
    `INSERT INTO cod_order_item ("id", "businessId", "storeId", "codOrderId", "variantId", "productId", "quantity",
       "unitPrice", "totalPrice", "offerIds")
     VALUES ($1, $2, $3, $1, $4, $5, 1, 9100, 9100, '{}')`,
    [seed.id, seed.businessId, seed.storeId, seed.variantId, seed.productId],
  );
}

const PACKED_KINDS = 40;
const FIRST_PACKED_PRODUCT = 8_300;
const FIRST_PACKED_VARIANT = 8_400;
const PACKED_KIND = 1;
export const PACKED_PRODUCT = String(FIRST_PACKED_PRODUCT + PACKED_KIND);
export const PACKED_VARIANT = String(FIRST_PACKED_VARIANT + PACKED_KIND);
export const holdsPackedGoods = ({ id }: FilterSeed): boolean => Number(id) % PACKED_KINDS === PACKED_KIND;

export const packEveryLine = (app: INestApplicationContext): Promise<unknown> =>
  sqlOf(app)(
    `INSERT INTO cod_order_item_component ("id", "businessId", "storeId", "itemId", "productId", "variantId",
       "quantity", "listPrice", "shareTotal")
     SELECT id, "businessId", "storeId", id, $1::int + (id % $3::int)::int, $2::int + (id % $3::int)::int, 1, 9100, 9100
     FROM cod_order_item`,
    [FIRST_PACKED_PRODUCT, FIRST_PACKED_VARIANT, PACKED_KINDS],
  );

/** The ids of `seeds` as the list orders them: newest first, the larger id first within one instant. */
export const listOrderOf = (seeds: readonly FilterSeed[]): string[] =>
  [...seeds]
    .sort((left, right) =>
      left.createdAt === right.createdAt
        ? Number(BigInt(right.id) - BigInt(left.id))
        : right.createdAt.localeCompare(left.createdAt),
    )
    .map((seed) => seed.id);
