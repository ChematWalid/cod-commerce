import { QueryFailedError } from 'typeorm';

/** Postgres' unique-violation code. */
const UNIQUE_VIOLATION = '23505';
/** The column a claim conflict names in the violation's detail (D3409). */
const QUOTE_HASH_COLUMN = '"quoteHash"';

/** A unique violation on a quote hash (`cod_order` or `intake_hold`): a concurrent intake claimed the token first. */
export function isQuoteClaimConflict(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driver = error.driverError as { code?: unknown; detail?: unknown };
  return (
    driver.code === UNIQUE_VIOLATION && typeof driver.detail === 'string' && driver.detail.includes(QUOTE_HASH_COLUMN)
  );
}
