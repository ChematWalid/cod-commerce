import { describe, expect, it } from 'vitest';
import { VisitorSessionPurgeService } from '../../application/visitor-session-purge.service';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import type { VisitorSessionPurgePort } from '../../domain/ports/visitor.port';
import {
  VISITOR_SESSION_PURGE_BATCH_SIZE,
  VISITOR_SESSION_PURGE_TIMEOUT_MS,
  VISITOR_SESSION_RETAIN_DAYS,
} from '../../domain/visitor-constants';
import { visitorSessionPurgeTask } from '../../infrastructure/visitor-session-purge.task';

const CTX = asOperationContext({});
const NOW = new Date('2026-11-29T04:15:00.000Z');
const FAR = new Date('2026-11-30T00:00:00.000Z');
const DAY_MS = 86_400_000;
const still = (): Date => NOW;
const NO_CURSOR = { read: () => Promise.resolve(null), write: () => Promise.resolve() };

/** Two businesses, each with `backlog` expired sessions, deleted batch by batch; records each call. */
function aPurge(backlog: number) {
  const calls: string[] = [];
  const left = new Map([
    ['41', backlog],
    ['42', backlog],
  ]);
  const sessions: VisitorSessionPurgePort = {
    deleteSeenBefore: (_ctx, businessId, cutoff, limit) => {
      calls.push(`${businessId}:${cutoff.toISOString()}:${String(limit)}`);
      const deleted = Math.min(left.get(businessId) ?? 0, limit);
      left.set(businessId, (left.get(businessId) ?? 0) - deleted);
      return Promise.resolve({ selected: deleted, deleted });
    },
  };
  const businesses = {
    businessIdsAfter: (_ctx: unknown, after: string | undefined) =>
      Promise.resolve(after === undefined ? ['41', '42'] : []),
  };
  return { service: new VisitorSessionPurgeService({ sessions, businesses, cursor: NO_CURSOR }), calls };
}

describe('the visitor session purge (D3483)', () => {
  it('deletes in every business the sessions last seen before the retention, batch by batch', async () => {
    // Arrange
    const { service, calls } = aPurge(VISITOR_SESSION_PURGE_BATCH_SIZE + 3);
    const cutoff = new Date(NOW.getTime() - VISITOR_SESSION_RETAIN_DAYS * DAY_MS).toISOString();

    // Act
    const outcome = await service.purge(CTX, { now: NOW, deadline: FAR, clock: still });

    // Assert
    expect(outcome).toEqual({ deleted: (VISITOR_SESSION_PURGE_BATCH_SIZE + 3) * 2, unfinished: 0 });
    const size = String(VISITOR_SESSION_PURGE_BATCH_SIZE);
    expect(calls).toEqual([
      `41:${cutoff}:${size}`,
      `41:${cutoff}:${size}`,
      `42:${cutoff}:${size}`,
      `42:${cutoff}:${size}`,
    ]);
  });

  it('stops at the deadline and says the run is unfinished', async () => {
    // Arrange
    const { service, calls } = aPurge(VISITOR_SESSION_PURGE_BATCH_SIZE * 5);
    let reads = 0;
    const clock = (): Date => {
      reads += 1;
      return reads > 2 ? FAR : NOW;
    };

    // Act
    const outcome = await service.purge(CTX, { now: NOW, deadline: FAR, clock });

    // Assert
    expect(outcome).toEqual({ deleted: VISITOR_SESSION_PURGE_BATCH_SIZE * 2, unfinished: 1 });
    expect(calls).toHaveLength(2);
  });

  it('runs the purge task under its timeout', () => {
    // Act
    const { timeout } = visitorSessionPurgeTask.options;

    // Assert
    expect(timeout).toBe(VISITOR_SESSION_PURGE_TIMEOUT_MS);
  });
});
