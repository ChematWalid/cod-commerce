/** The CHECK of a business-wide carriers table (D5105): its rows belong to no store. */
export const BUSINESS_WIDE_CHECK = '"storeId" IS NULL';

/** The SQL condition that `column` holds one of `values`, for the closed sets and the live-only indexes. */
export const oneOf = (column: string, values: readonly string[]): string =>
  `"${column}" IN (${values.map((value) => `'${value}'`).join(', ')})`;
