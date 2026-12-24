import { describe, expect, it, vi } from 'vitest';
import { ParcelActionPurge } from '../../application/parcel-action-purge.service';

describe('the purge of finished parcel actions', () => {
  it('deletes batch after batch until one is not full, counting back 30 days', async () => {
    // Arrange
    const deleteSettledBefore = vi
      .fn<(before: Date, limit: number) => Promise<number>>()
      .mockImplementationOnce((_before, limit) => Promise.resolve(limit))
      .mockResolvedValueOnce(4);

    // Act
    const outcome = await new ParcelActionPurge({ deleteSettledBefore }).run(new Date('2026-12-31T03:50:00Z'));

    // Assert
    expect(outcome).toEqual({ deleted: 1_004 });
    expect(deleteSettledBefore.mock.calls.map(([before]) => before)).toEqual(
      Array(2).fill(new Date('2026-12-01T03:50:00Z')),
    );
  });
});
