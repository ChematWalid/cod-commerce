import { preBootstrapConfig, resetConfig } from '@vendure/core';
import { DataSource } from 'typeorm';
import type { AppEnv } from '../../../src/config/env';
import { buildVendureConfig } from '../../../src/config/vendure-config';

/** Reverts newest first until no migration at or after `timestamp` is left. */
export async function revertThrough(env: AppEnv, timestamp: number): Promise<void> {
  const config = await preBootstrapConfig(buildVendureConfig(env, 'migrate'));
  const dataSource = await new DataSource({ ...config.dbConnectionOptions, synchronize: false }).initialize();
  try {
    for (;;) {
      const [newest] = await dataSource.query<{ timestamp: string }[]>(
        'SELECT "timestamp" FROM migrations ORDER BY "timestamp"::bigint DESC LIMIT 1',
      );
      if (newest === undefined || Number(newest.timestamp) < timestamp) break;
      await dataSource.undoLastMigration({ transaction: 'each' });
    }
  } finally {
    await dataSource.destroy();
    resetConfig();
  }
}
