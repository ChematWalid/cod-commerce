import { describe, expect, it } from 'vitest';
import { reclaimStep } from '../../domain/reclaim';

const NOW = new Date('2026-12-20T09:30:00Z');

describe('reclaimStep', () => {
  it('makes hop 2 of max 3 hop 3 and flags it', () => {
    // Act
    const step = reclaimStep({ hops: 2, flagged: false }, 3, true, NOW);

    // Assert
    expect(step).toEqual({ hops: 3, flagged: true, reason: 'reclaim', assignedAt: NOW });
  });

  it('moves an order below the limit without a flag', () => {
    // Act
    const step = reclaimStep({ hops: 0, flagged: false }, 3, true, NOW);

    // Assert
    expect(step).toEqual({ hops: 1, flagged: false, reason: 'reclaim', assignedAt: NOW });
  });

  it('still counts a hop for a kept order and restarts its clock', () => {
    // Act
    const step = reclaimStep({ hops: 1, flagged: false }, 3, false, NOW);

    // Assert
    expect(step).toEqual({ hops: 2, flagged: false, reason: 'reclaim-kept', assignedAt: NOW });
  });
});
