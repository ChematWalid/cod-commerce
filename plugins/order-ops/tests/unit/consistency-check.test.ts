import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONSISTENCY_DRIFT_LOG_MAX } from '../../domain/constants';
import type { ConsistencyCheckReader } from '../../infrastructure/consistency-check.reader';
import { checkConsistency } from '../../infrastructure/consistency-check.task';

/** A reader whose orders all drifted, served in keyset pages as the real one. */
const driftedReader = (count: number): ConsistencyCheckReader => {
  const rows = Array.from({ length: count }, (_, index) => ({
    id: String(index + 1),
    orderId: String(index + 1),
    businessId: '1',
    codStatus: 'Pending',
    vendureState: 'Cancelled',
  }));
  const pairsAfter = (afterId: string, limit: number) =>
    Promise.resolve(rows.filter((row) => Number(row.id) > Number(afterId)).slice(0, limit));
  return { pairsAfter } as unknown as ConsistencyCheckReader;
};

describe('checkConsistency', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('names the first drifted orders only, then logs the total once', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const total = CONSISTENCY_DRIFT_LOG_MAX + 25;

    // Act
    const result = await checkConsistency(driftedReader(total), 40);

    // Assert
    expect(result).toEqual({ scanned: total, drifted: total });
    expect(warn).toHaveBeenCalledTimes(CONSISTENCY_DRIFT_LOG_MAX + 1);
    expect(String(warn.mock.calls.at(-1)?.[0])).toContain(`${String(total)} orders`);
  });
});
