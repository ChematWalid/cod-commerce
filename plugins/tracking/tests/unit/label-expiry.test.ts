import { toBusinessId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { LabelExpiryFailedError, LabelExpiryService } from '../../application/label-expiry.service';
import type { FinishedLabelJob } from '../../domain/ports/label-expiry.port';

const jobOf = (id: number): FinishedLabelJob => ({
  id: String(id),
  businessId: toBusinessId('1'),
  updatedAt: new Date('2026-12-01T00:00:00Z'),
});

/** An expiry over `count` finished jobs, of which `broken` cannot be deleted. */
function expiryOver(count: number, broken?: string) {
  const all = Array.from({ length: count }, (_, index) => jobOf(index + 1));
  const forgotten: string[] = [];
  const finishedBefore = vi.fn(
    ({ limit, after }: { before: Date; limit: number; after?: FinishedLabelJob | undefined }) =>
      Promise.resolve(all.filter(({ id }) => Number(id) > Number(after?.id ?? 0)).slice(0, limit)),
  );
  const signals = { labelsExpired: vi.fn(), labelExpiryFailed: vi.fn() };
  const forget = ({ id }: FinishedLabelJob): Promise<void> => {
    if (id === broken) return Promise.reject(new TypeError('storage away'));
    forgotten.push(id);
    return Promise.resolve();
  };
  return { service: new LabelExpiryService({ finishedBefore, forget }, signals), finishedBefore, forgotten, signals };
}

describe('the expiry of label files', () => {
  it('forgets every page of the jobs that ended over 7 days ago', async () => {
    // Arrange
    const { service, finishedBefore, forgotten, signals } = expiryOver(150);

    // Act
    const outcome = await service.run(new Date('2026-12-23T03:40:00Z'));

    // Assert
    expect(outcome).toEqual({ expired: 150 });
    expect(forgotten).toHaveLength(150);
    expect(finishedBefore.mock.calls[0]?.[0].before).toEqual(new Date('2026-12-16T03:40:00Z'));
    expect(signals.labelsExpired).toHaveBeenCalledWith(150);
  });

  it('goes on past a file it cannot delete, then fails the run', async () => {
    // Arrange
    const { service, forgotten, signals } = expiryOver(3, '2');

    // Act
    const run = service.run(new Date());

    // Assert
    await expect(run).rejects.toThrow(LabelExpiryFailedError);
    expect(forgotten).toEqual(['1', '3']);
    expect(signals.labelsExpired).toHaveBeenCalledWith(2);
    expect(signals.labelExpiryFailed).toHaveBeenCalledWith({ businessId: '1', jobId: '2' }, expect.any(TypeError));
  });
});
