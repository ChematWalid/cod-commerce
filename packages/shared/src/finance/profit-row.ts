import { BUSINESS_TIME_ZONE } from '../time';
import type { ProfitLineKey } from './profit-line-rules';

/** The names a statement gives its parameters: the business, and the instants a range starts at and ends before. */
export interface ProfitParameters {
  readonly business: string;
  readonly from: string;
  readonly before: string;
}

/** {@link ProfitParameters} with the store to keep to, a parameter that is null for the whole business. */
export interface ProfitStoreParameters extends ProfitParameters {
  readonly store: string;
}

/** Whether the row `alias` belongs to `store`, or `store` is null. */
export const ofStoreSql = (store: string, alias: string): string =>
  `(${store} IS NULL OR ${alias}."storeId" = ${store})`;

/** Whether `at`, a `timestamptz`, is in the range. */
export const inRangeSql = ({ from, before }: Pick<ProfitParameters, 'from' | 'before'>, at: string): string =>
  `(${at} >= ${from} AND ${at} < ${before})`;

/** The values of a list of our own keys, quoted for an `IN (...)`. */
export const quotedListSql = (values: readonly string[]): string => values.map((value) => `'${value}'`).join(', ');

/** How an amount that names no product is shared over those of its order: by the worth of the `accepted` or the `ordered` units, of those that arrived with its `returned` goods, or of those of its original an exchange `replaced` (D6408, D6437). */
export type ProfitSplit = 'accepted' | 'ordered' | 'returned' | 'replaced';

/** The SQL of each column of a profit row; `amount` is above 0 where it adds to profit, `productId` and `adId` what it belongs to as a whole, `packagingId` the packaging that was used or lost, `detail` the cost category or ad platform, and `isUnknown` where a price is missing. */
export interface ProfitRowColumns {
  readonly line: ProfitLineKey;
  readonly storeId: string;
  readonly day: string;
  readonly amount: string;
  readonly codOrderId?: string;
  readonly itemId?: string;
  readonly returnId?: string;
  readonly productId?: string;
  readonly packagingId?: string;
  readonly adId?: string;
  readonly splitBy?: ProfitSplit;
  readonly detail?: string;
  readonly isUnknown?: string;
}

/** The day (`YYYY-MM-DD`) of the business that `at`, a `timestamptz`, falls on. */
export const businessDaySql = (at: string): string =>
  `to_char((${at}) AT TIME ZONE '${BUSINESS_TIME_ZONE}', 'YYYY-MM-DD')`;

/** {@link businessDaySql} as a `date`, to join or compare on. */
export const businessDateSql = (at: string): string => `((${at}) AT TIME ZONE '${BUSINESS_TIME_ZONE}')::date`;

/** The instant the day `day`, a `date`, starts for the business. */
export const dayStartSql = (day: string): string => `((${day})::timestamp AT TIME ZONE '${BUSINESS_TIME_ZONE}')`;

/** The select list of one profit row, the same columns and types for every owner, so that their rows can be united. */
export const profitRowSql = ({
  line,
  storeId,
  day,
  amount,
  codOrderId = 'NULL',
  itemId = 'NULL',
  returnId = 'NULL',
  productId = 'NULL',
  packagingId = 'NULL',
  adId = 'NULL',
  splitBy,
  detail = 'NULL',
  isUnknown = 'FALSE',
}: ProfitRowColumns): string => `SELECT (${storeId})::bigint AS "storeId", (${codOrderId})::bigint AS "codOrderId",
    (${itemId})::bigint AS "itemId", (${returnId})::bigint AS "returnId",
    (${productId})::bigint AS "productId", (${packagingId})::bigint AS "packagingId", (${adId})::text AS "adId", '${line}'::text AS line,
    (${day})::text AS day, (${amount})::bigint AS amount,
    ${splitBy === undefined ? 'NULL' : `'${splitBy}'`}::text AS "splitBy", (${detail})::text AS detail,
    (${isUnknown}) AS "isUnknown"`;
