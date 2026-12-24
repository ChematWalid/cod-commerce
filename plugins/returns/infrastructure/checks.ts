/** Every row of a return belongs to a store. */
export const STORE_REQUIRED_CHECK = '"storeId" IS NOT NULL';

/** The SQL condition that `column` holds one of `values`, for the closed sets and the partial indexes. */
export const oneOf = (column: string, values: readonly string[]): string =>
  `"${column}" IN (${values.map((value) => `'${value}'`).join(', ')})`;
