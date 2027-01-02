import type { DueJob } from '@cod/plugin-platform-jobs';
import { TRACKING_ERROR_CODES } from '@cod/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { labelJobDataOf } from '../../infrastructure/labels/label-job.queue';
import { LabelJobReconcileSource } from '../../infrastructure/labels/label-job.reconcile-source';
import { trackingSignals } from '../../infrastructure/tracking.signals';

const NOW = new Date('2027-01-02T10:00:00.000Z');
const STALLED: DueJob = { queue: 'documents', data: labelJobDataOf('9', '41'), attempts: 3, stuckSince: NOW };

function givingUp(move: () => Promise<boolean>) {
  const moved = vi.fn(move);
  const told = vi.spyOn(trackingSignals, 'labelJobGivenUp').mockImplementation(() => undefined);
  const source = new LabelJobReconcileSource({} as never, { move: moved } as never);
  return { ending: source.markExhausted(STALLED), moved, told };
}

afterEach(() => vi.restoreAllMocks());

describe('a label job whose worker was lost', () => {
  it('ends failed in its own business and is counted', async () => {
    // Act
    const { ending, moved, told } = givingUp(() => Promise.resolve(true));

    // Assert
    expect(await ending).toBe(true);
    expect(moved).toHaveBeenCalledWith({ businessId: '9' }, '41', {
      status: 'failed',
      errorCode: TRACKING_ERROR_CODES.LABELS_FAILED,
    });
    expect(told.mock.calls).toEqual([[{ businessId: '9', jobId: '41' }]]);
  });

  it('is not counted when it was over already', async () => {
    // Act
    const { ending, told } = givingUp(() => Promise.resolve(false));

    // Assert
    expect(await ending).toBe(false);
    expect(told).not.toHaveBeenCalled();
  });

  it('is not counted when it could not be ended, for the next run finds it again', async () => {
    // Act
    const { ending, told } = givingUp(() => Promise.reject(new Error('away')));

    // Assert
    await expect(ending).rejects.toThrow('away');
    expect(told).not.toHaveBeenCalled();
  });
});
