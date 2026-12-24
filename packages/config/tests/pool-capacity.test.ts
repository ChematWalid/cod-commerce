import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { concurrentJobsOf, jobsOfPool, QUEUE_POOLS, WORKER_EXTRA_DB_CONNECTIONS } from '../../shared/src/queues';

const repoRoot = resolve(__dirname, '../../..');

interface ComposeFile {
  readonly services: Record<string, { readonly environment?: Record<string, string> }>;
}

const defaultOf = (value: string | undefined): number => Number(/:-(\d+)\}$/.exec(value ?? '')?.[1]);

describe('worker pool sizing (#270 items 10 and 12, docs/ops/capacity.md)', () => {
  it('gives the compose worker one connection per job it can run at once, plus the export burst', () => {
    // Arrange
    const compose = parse(readFileSync(join(repoRoot, 'docker-compose.yml'), 'utf8'), { merge: true }) as ComposeFile;

    // Act
    const workerPool = defaultOf(compose.services['worker']?.environment?.['DB_POOL_MAX']);

    // Assert
    expect(workerPool).toBeGreaterThanOrEqual(concurrentJobsOf('all') + WORKER_EXTRA_DB_CONNECTIONS);
  });

  it('documents the numbers it checks', () => {
    // Arrange
    const capacity = readFileSync(join(repoRoot, 'docs/ops/capacity.md'), 'utf8');

    // Assert
    for (const pool of QUEUE_POOLS) expect(capacity).toContain(`| ${pool} | ${String(jobsOfPool(pool))} |`);
  });
});
