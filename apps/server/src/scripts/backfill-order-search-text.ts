import { DataSource } from 'typeorm';
import { buildDbConfig } from '../config/db.config';
import { loadEnv } from '../config/env';
import { CodOrderSearchText1796000000003 } from '../migrations/1796000000003-cod-order-search-text';

/**
 * Reruns the order search text backfill of `CodOrderSearchText1796000000003` on `DATABASE_URL_DIRECT`, once the deploy
 * that brought it is complete: the previous release may have written old-style text meanwhile (D4205). Only stale rows
 * are rewritten. Usage: `pnpm --filter @cod/server backfill:order-search-text`.
 */
async function main(): Promise<void> {
  const source = new DataSource({ ...buildDbConfig(loadEnv(), 'migrate'), migrations: [] });
  await source.initialize();
  try {
    await CodOrderSearchText1796000000003.backfill(source);
  } finally {
    await source.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
