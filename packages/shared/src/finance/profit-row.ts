import { BUSINESS_TIME_ZONE } from '../time';
import type { ProfitLineKey } from './profit-line-rules';

/** The names a statement gives its parameters: the business, and the instants a range starts at and ends before. */
export interface ProfitParameters {
  readonly business: string;
  readonly from: string;
  readonly before: string;
}

/** How an amount is shared over products: `product`, whole, to the one whose id is the row's `detail`; `accepted` and `ordered`, over the lines of its order by the worth of those units. */
export type ProfitSplit = 'product' | 'accepted' | 'ordered';

/** The SQL of each column of a profit row; `amount` is above 0 where it adds to profit, and `isUnknown` where a price is missing. */
export interface ProfitRowColumns {
  readonly line: ProfitLineKey;
  readonly storeId: string;
  readonly day: string;
  readonly amount: string;
  readonly codOrderId?: string;
  readonly itemId?: string;
  readonly returnId?: string;
  readonly splitBy?: ProfitSplit;
  readonly detail?: string;
  readonly isUnknown?: string;
}

/** The day (`YYYY-MM-DD`) of the business that `at`, a `timestamptz`, falls on. */
export const businessDaySql = (at: string): string =>
  `to_char((${at}) AT TIME ZONE '${BUSINESS_TIME_ZONE}', 'YYYY-MM-DD')`;

/** The select list of one profit row, the same columns and types for every owner, so that their rows can be united. */
export const profitRowSql = ({
  line,
  storeId,
  day,
  amount,
  codOrderId = 'NULL',
  itemId = 'NULL',
  returnId = 'NULL',
  splitBy,
  detail = 'NULL',
  isUnknown = 'FALSE',
}: ProfitRowColumns): string => `SELECT (${storeId})::bigint AS "storeId", (${codOrderId})::bigint AS "codOrderId",
    (${itemId})::bigint AS "itemId", (${returnId})::bigint AS "returnId", '${line}'::text AS line,
    (${day})::text AS day, (${amount})::bigint AS amount,
    ${splitBy === undefined ? 'NULL' : `'${splitBy}'`}::text AS "splitBy", (${detail})::text AS detail,
    (${isUnknown}) AS "isUnknown"`;
