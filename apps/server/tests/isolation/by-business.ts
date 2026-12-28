export const BY_BUSINESS = (table: string): string =>
  `SELECT count(*)::int AS n FROM "${table}" WHERE "businessId" = $1`;
