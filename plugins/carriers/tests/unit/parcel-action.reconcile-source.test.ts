import type { DueJob } from '@cod/plugin-platform-jobs';
import { describe, expect, it, vi } from 'vitest';
import type { ActionClaim } from '../../application/parcel-action-hold';
import { RunParcelActionService } from '../../application/run-parcel-action.service';
import { ParcelActionReconcileSource } from '../../infrastructure/parcel-action.reconcile-source';

const DUE: DueJob = {
  queue: 'dispatch',
  data: { jobId: 'pac-3', groupId: '3', kind: 'refresh', businessId: '1' },
  attempts: 5,
  stuckSince: new Date('2027-01-02T10:00:00.000Z'),
};
const USED_UP: ActionClaim = {
  kind: 'exhausted',
  actions: [{ id: '8', parcelId: '7', kind: 'refresh', carrierAccountId: '4' } as never],
  end: { status: 'failed', code: 'none' } as never,
};

function givingUp(claim: () => Promise<ActionClaim>) {
  const actionEnded = vi.fn();
  const runner = new RunParcelActionService({ holds: { claim }, signals: { actionEnded } } as never);
  const scopes = { of: (businessId: string) => Promise.resolve({ businessId }) };
  const source = new ParcelActionReconcileSource({} as never, scopes as never, {} as never, runner);
  return { ending: source.markExhausted(DUE), actionEnded };
}

describe('parcel actions whose runs are used up', () => {
  it('are ended and told', async () => {
    // Act
    const { ending, actionEnded } = givingUp(() => Promise.resolve(USED_UP));

    // Assert
    expect(await ending).toBe(true);
    expect(actionEnded).toHaveBeenCalledTimes(1);
  });

  it('are not counted when they are over already or another run holds them', async () => {
    // Act
    const { ending, actionEnded } = givingUp(() => Promise.resolve(null));

    // Assert
    expect(await ending).toBe(false);
    expect(actionEnded).not.toHaveBeenCalled();
  });

  it('are not counted when they could not be ended, for the next run finds them again', async () => {
    // Act
    const { ending, actionEnded } = givingUp(() => Promise.reject(new Error('away')));

    // Assert
    await expect(ending).rejects.toThrow('away');
    expect(actionEnded).not.toHaveBeenCalled();
  });
});
