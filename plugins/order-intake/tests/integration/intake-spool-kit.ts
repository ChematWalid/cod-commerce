import type { INestApplication } from '@nestjs/common';
import { RequestContextService } from '@vendure/core';
import { QueryFailedError } from 'typeorm';
import { vi } from 'vitest';
import { IntakeSpoolReplayService, type SpoolReplayReport } from '../../application/intake-spool-replay.service';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { TenantIntakeTransaction } from '../../infrastructure/tenant-intake-transaction.adapter';
import { ValkeyIntakeSpool } from '../../infrastructure/valkey-intake-spool';
import { sql } from './order-intake-http-kit';

/** Entries one clean-up read takes. */
const CLEAR_PAGE = 1000;
/** A replay run's budget in the tests: far more than twenty entries need. */
const TEST_REPLAY_BUDGET_MS = 120_000;

/**
 * What node-postgres and TypeORM throw when an operator shuts Postgres down (`57P01`): the seam the tests fail the
 * intake with, rather than stopping the shared Postgres other files use.
 */
export const postgresShutdown = (): Error =>
  new QueryFailedError(
    'BEGIN',
    [],
    Object.assign(new Error('terminating connection due to administrator command'), {
      code: '57P01',
      severity: 'FATAL',
    }),
  );

/** Makes every intake transaction fail as if Postgres went away, until the returned function puts it back. */
export function failIntakeTransactions(app: INestApplication): () => void {
  const spy = vi.spyOn(app.get(TenantIntakeTransaction), 'run').mockRejectedValue(postgresShutdown());
  return () => {
    spy.mockRestore();
  };
}

/** The suite's spool. */
export const spoolOf = (app: INestApplication): ValkeyIntakeSpool => app.get(ValkeyIntakeSpool);

/** Empties the suite's spool stream, so a case starts from nothing. */
export async function clearSpool(app: INestApplication): Promise<void> {
  const spool = spoolOf(app);
  for (;;) {
    const entries = await spool.oldest(CLEAR_PAGE, null);
    if (entries.length === 0) return;
    await spool.remove(entries.map((entry) => entry.streamId));
  }
}

/** One replay run, as the scheduled task runs it once `/readyz` is green. */
export async function replaySpool(app: INestApplication): Promise<SpoolReplayReport> {
  const ctx = await app.get(RequestContextService).create({ apiType: 'admin' });
  const deadline = new Date(Date.now() + TEST_REPLAY_BUDGET_MS);
  return app.get(IntakeSpoolReplayService).replay(asOperationContext(ctx), { deadline, clock: () => new Date() });
}

/** How many `cod_order` rows claim one of `quoteHashes`. */
export async function ordersOfHashes(app: INestApplication, quoteHashes: readonly string[]): Promise<number> {
  const rows = await sql<{ n: number }>(app, 'SELECT count(*)::int AS n FROM cod_order WHERE "quoteHash" = ANY($1)', [
    quoteHashes,
  ]);
  return rows[0]?.n ?? 0;
}
