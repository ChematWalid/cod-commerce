import type { BucketCounts } from '../../domain/ports/movement-recorder.port';

export const wholeCounts = (shelf = 0, damaged = 0): BucketCounts => ({
  ...{ shelf, damaged },
  restartedAt: 0,
  lastShelfCounts: { everywhere: shelf, atRest: 0, perLocation: new Map() },
});

export const countsAt = (lastCounts: Readonly<Record<string, number>>, atRest = 0): BucketCounts => ({
  ...{ shelf: Math.max(atRest, ...Object.values(lastCounts)), damaged: 0 },
  restartedAt: 0,
  lastShelfCounts: { everywhere: 0, atRest, perLocation: new Map(Object.entries(lastCounts)) },
});
