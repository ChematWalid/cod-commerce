import { describe, expect, it } from 'vitest';
import { type PurgeRun, rotatingPurge, type RotatingPurgeJob } from '../../application/rotating-purge';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import type { PurgeCursorPort } from '../../domain/ports/purge-cursor.port';

const CTX = asOperationContext({});
const NOW = new Date('2026-11-29T04:15:00.000Z');
const FAR = new Date('2100-01-01T00:00:00.000Z');
const BATCH = 10;
const PAGE = 3;
const TASK = 'a-purge';

/** Ten businesses with ids of mixed lengths (sorted as numbers), each with `backlog` expired rows. */
function aWorld(backlog: number) {
  const ids = ['9', '41', '42', '100', '101', '102', '1000', '1001', '1002', '1003'];
  const left = new Map(ids.map((id) => [id, backlog]));
  const deletedFrom: string[] = [];
  const stored: { value: string | null } = { value: null };
  const cursor: PurgeCursorPort = {
    read: () => Promise.resolve(stored.value),
    write: (_task, businessId) => {
      stored.value = businessId;
      return Promise.resolve();
    },
  };
  const businesses = {
    businessIdsAfter: (_ctx: unknown, after: string | undefined, limit: number) => {
      const start = after === undefined ? 0 : ids.indexOf(after) + 1;
      return Promise.resolve(ids.slice(start, start + limit));
    },
  };
  const job: RotatingPurgeJob = {
    taskId: TASK,
    pageSize: PAGE,
    batchSize: BATCH,
    deleteBatch: (businessId) => {
      const deleted = Math.min(left.get(businessId) ?? 0, BATCH);
      left.set(businessId, (left.get(businessId) ?? 0) - deleted);
      deletedFrom.push(businessId);
      return Promise.resolve({ selected: deleted, deleted });
    },
  };
  return { ports: { businesses, cursor }, job, left, deletedFrom, stored };
}

/** A run whose clock allows `batches` delete statements before the deadline. */
function aRunOf(batches: number): PurgeRun {
  let reads = 0;
  return {
    now: NOW,
    deadline: FAR,
    clock: () => {
      reads += 1;
      return reads > batches ? FAR : NOW;
    },
  };
}

describe('the rotating purge (#357)', () => {
  it('covers 2K distinct businesses in two runs whose deadline allows K businesses each', async () => {
    // Arrange: one batch empties a business (backlog under the batch size), K = 3 batches per run.
    const world = aWorld(BATCH - 1);

    // Act
    await rotatingPurge(CTX, world.ports, world.job, aRunOf(3));
    await rotatingPurge(CTX, world.ports, world.job, aRunOf(3));

    // Assert
    expect(new Set(world.deletedFrom).size).toBe(6);
    expect(world.deletedFrom).toEqual(['9', '41', '42', '100', '101', '102']);
  });

  it('wraps round to the first businesses after the last one', async () => {
    // Arrange
    const world = aWorld(BATCH - 1);
    world.stored.value = '1002';

    // Act
    const outcome = await rotatingPurge(CTX, world.ports, world.job, aRunOf(3));

    // Assert
    expect(world.deletedFrom).toEqual(['1003', '9', '41']);
    expect(outcome.unfinished).toBe(1);
    expect(world.stored.value).toBe('41');
  });

  it('moves past a business the deadline cut, and finishes it on the way round', async () => {
    // Arrange: business 9 needs three batches, a run allows two.
    const world = aWorld(0);
    world.left.set('9', BATCH * 2 + 1);

    // Act
    await rotatingPurge(CTX, world.ports, world.job, aRunOf(2));
    const cursorAfterFirst = world.stored.value;
    await rotatingPurge(CTX, world.ports, world.job, aRunOf(100));

    // Assert
    expect(cursorAfterFirst).toBe('9');
    expect(world.left.get('9')).toBe(0);
    expect(world.deletedFrom.at(-1)).toBe('9');
    expect(world.stored.value).toBeNull();
  });

  it('starts the next run at a business the deadline left untouched', async () => {
    // Arrange
    const world = aWorld(BATCH - 1);

    // Act: two businesses emptied, the deadline strikes before the third's first batch.
    await rotatingPurge(CTX, world.ports, world.job, aRunOf(2));

    // Assert
    expect(world.stored.value).toBe('41');
  });

  it('forgets the cursor once a run went round every business, and visits each exactly once', async () => {
    // Arrange
    const world = aWorld(BATCH - 1);
    world.stored.value = '101';

    // Act
    const outcome = await rotatingPurge(CTX, world.ports, world.job, aRunOf(100));

    // Assert
    expect(outcome).toEqual({ deleted: (BATCH - 1) * 10, unfinished: 0 });
    expect([...world.deletedFrom].sort()).toEqual([...world.left.keys()].sort());
    expect(world.stored.value).toBeNull();
  });
});
