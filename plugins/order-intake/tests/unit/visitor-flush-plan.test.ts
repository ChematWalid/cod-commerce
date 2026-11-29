import { describe, expect, it } from 'vitest';
import type { BufferedVisit, VisitorHit } from '../../domain/visitor';
import { visitorFlushPlanOf } from '../../domain/visitor-flush-plan';

const NOW = new Date('2026-11-29T10:00:00.000Z');
const STORE_A = '4200000000000000001';
const STORE_B = '4200000000000000002';

const aVisit = (streamId: string, device: number, overrides: Partial<VisitorHit> = {}): BufferedVisit => ({
  streamId,
  hit: {
    kind: 'track',
    businessId: '4100000000000000001',
    storeId: STORE_A,
    deviceId: `00000000-0000-4000-8000-${String(device).padStart(12, '0')}`,
    path: '/',
    referrer: null,
    attribution: null,
    occurredAt: NOW,
    ...overrides,
  },
});

describe('the visitor flush plan (#355)', () => {
  it("drops a store's page views past its budget for the run, oldest kept, and spares the other stores", () => {
    // Arrange: store A floods with five devices, store B sends one.
    const entries = [
      ...[1, 2, 3, 4, 5].map((n) => aVisit(`1-${String(n)}`, n)),
      aVisit('1-6', 6, { storeId: STORE_B }),
    ];

    // Act
    const plan = visitorFlushPlanOf(entries, NOW, 2);

    // Assert
    expect(plan.events.map((event) => event.streamId)).toEqual(['1-1', '1-2', '1-6']);
    expect(plan.overBudget).toBe(3);
    expect(plan.sessions).toHaveLength(3);
  });

  it('leaves the session count unchanged by random device ids beyond the budget', () => {
    // Arrange
    const flood = Array.from({ length: 100 }, (_, n) => aVisit(`2-${String(n)}`, n));

    // Act
    const plan = visitorFlushPlanOf(flood, NOW, 10);

    // Assert
    expect(plan.sessions).toHaveLength(10);
    expect(plan.overBudget).toBe(90);
  });

  it('merges one device seen in several batches of the run into a single session update', () => {
    // Arrange
    const later = new Date(NOW.getTime() + 60_000);
    const entries = [aVisit('1-1', 1), aVisit('1-2', 2), aVisit('1-3', 1, { occurredAt: later, path: '/p' })];

    // Act
    const plan = visitorFlushPlanOf(entries, NOW, 100);

    // Assert
    expect(plan.sessions).toHaveLength(2);
    expect(plan.sessions[0]).toMatchObject({ firstSeenAt: NOW, lastSeenAt: later, landingPath: '/' });
  });

  it('counts unreadable entries and beacons apart, never against a budget', () => {
    // Arrange
    const entries: BufferedVisit[] = [
      { streamId: '1-1', hit: null },
      aVisit('1-2', 2, { kind: 'beacon' }),
      aVisit('1-3', 3),
    ];

    // Act
    const plan = visitorFlushPlanOf(entries, NOW, 1);

    // Assert
    expect(plan).toMatchObject({ unwritable: 2, overBudget: 0 });
    expect(plan.events.map((event) => event.streamId)).toEqual(['1-3']);
  });
});
