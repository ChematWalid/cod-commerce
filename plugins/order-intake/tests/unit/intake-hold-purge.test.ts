import { describe, expect, it } from 'vitest';
import { IntakeHoldPurgeService } from '../../application/intake-hold-purge.service';
import { INTAKE_HOLD_PURGE_BATCH_SIZE, INTAKE_HOLD_PURGE_TIMEOUT_MS } from '../../domain/constants';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { intakeHoldPurgeTask } from '../../infrastructure/intake-hold-purge.task';

const CTX = asOperationContext({});
const NOW = new Date('2026-12-04T04:15:00.000Z');
const FAR = new Date('2026-12-05T00:00:00.000Z');
const NO_CURSOR = { read: () => Promise.resolve(null), write: () => Promise.resolve() };

describe('the intake hold purge (D4515)', () => {
  it('deletes in every business the holds expired at the run instant, batch by batch', async () => {
    // Arrange
    const calls: string[] = [];
    const left = new Map([
      ['41', INTAKE_HOLD_PURGE_BATCH_SIZE + 3],
      ['42', 5],
    ]);
    const service = new IntakeHoldPurgeService({
      holds: {
        deleteExpired: (_ctx, businessId, now, limit) => {
          calls.push(`${businessId}:${now.toISOString()}`);
          const deleted = Math.min(left.get(businessId) ?? 0, limit);
          left.set(businessId, (left.get(businessId) ?? 0) - deleted);
          return Promise.resolve({ selected: deleted, deleted });
        },
      },
      businesses: { businessIdsAfter: (_ctx, after) => Promise.resolve(after === undefined ? ['41', '42'] : []) },
      cursor: NO_CURSOR,
    });

    // Act
    const outcome = await service.purge(CTX, { now: NOW, deadline: FAR, clock: () => NOW });

    // Assert
    expect(outcome).toEqual({ deleted: INTAKE_HOLD_PURGE_BATCH_SIZE + 8, unfinished: 0 });
    expect(calls.map((call) => call.split(':')[0])).toEqual(['41', '41', '42']);
    expect(new Set(calls.map((call) => call.slice(3))).size).toBe(1);
  });

  it('runs the purge task under its timeout', () => {
    // Act
    const { timeout } = intakeHoldPurgeTask.options;

    // Assert
    expect(timeout).toBe(INTAKE_HOLD_PURGE_TIMEOUT_MS);
  });
});
