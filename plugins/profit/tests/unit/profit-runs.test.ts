import { RateLimitedError } from '@cod/plugin-rate-limit';
import { toBusinessId } from '@cod/shared';
import type { TransactionalConnection } from '@vendure/core';
import { expect, it, vi } from 'vitest';
import { PROFIT_RUNS_PER_BUSINESS, PROFIT_STATEMENT_MAX_MS } from '../../domain/constants';
import { ProfitRangeTooLargeError } from '../../domain/errors';
import { ProfitRuns } from '../../infrastructure/profit-runs';
import type { OtelProfitSignals } from '../../infrastructure/profit.signals';

const SCOPE = { businessId: toBusinessId('9') };

function runsWith(places: readonly unknown[]) {
  const query = vi.fn<(statement: string, parameters: unknown[]) => Promise<readonly unknown[]>>(() =>
    Promise.resolve(places),
  );
  const connection = { getRepository: () => ({ query }) } as unknown as TransactionalConnection;
  const signals = { measured: (_view: unknown, _scope: unknown, work: () => unknown) => work() };
  return { query, runs: new ProfitRuns(connection, signals as unknown as OtelProfitSignals) };
}

it('takes one of the places of its business and limits the time of each statement before any work', async () => {
  const { query, runs } = runsWith([{ place: 1 }]);

  const asked = await runs.run('report', SCOPE, () => Promise.resolve(query.mock.calls.length));

  expect(asked).toBe(2);
  expect(query.mock.calls.map(([, parameters]) => parameters)).toEqual([
    ['9', PROFIT_RUNS_PER_BUSINESS],
    [String(PROFIT_STATEMENT_MAX_MS)],
  ]);
});

it('refuses one view more than a business may have at once, without working it out', async () => {
  const { runs } = runsWith([]);
  const work = vi.fn(() => Promise.resolve());

  await expect(runs.run('report', SCOPE, work)).rejects.toBeInstanceOf(RateLimitedError);
  expect(work).not.toHaveBeenCalled();
});

it('says that the range is too large when Postgres stops a statement, and hands any other failure through', async () => {
  const { runs } = runsWith([{ place: 1 }]);
  const stopped = Object.assign(new Error('query failed'), { driverError: { code: '57014' } });
  const other = Object.assign(new Error('query failed'), { driverError: { code: '42P01' } });

  await expect(runs.run('ads', SCOPE, () => Promise.reject(stopped))).rejects.toBeInstanceOf(ProfitRangeTooLargeError);
  await expect(runs.run('ads', SCOPE, () => Promise.reject(other))).rejects.toBe(other);
});
