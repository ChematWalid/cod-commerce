import { describe, expect, it } from 'vitest';
import { IntakeTransaction } from '../../application/intake-transaction';
import type { IntakeClaim } from '../../domain/intake';
import { HoldAlreadyHandledError } from '../../domain/errors';
import { aDraft } from '../support/intake-fixtures';
import { aHoldClaim, aPlacement } from '../support/placement-fixtures';
import { A_CONTEXT, A_HOLD_ID, recordingTransactionPorts, type StepLog } from '../support/recording-ports';

describe('a hold release placement (D4507)', () => {
  /** Ports whose hold store answers `deleted` for every delete. */
  const portsDeleting = (steps: StepLog, deleted: boolean, claim: IntakeClaim | null = null) => {
    const ports = recordingTransactionPorts(steps, claim);
    const remove = ports.holds.delete.bind(ports.holds);
    return {
      ...ports,
      holds: {
        ...ports.holds,
        delete: async (...args: Parameters<typeof remove>) => (await remove(...args)) && deleted,
      },
    };
  };

  it('takes the quote lock, deletes its hold, then places as usual', async () => {
    // Arrange
    const steps: StepLog = [];
    const transaction = new IntakeTransaction(portsDeleting(steps, true));

    // Act
    const outcome = await transaction.place(A_CONTEXT, { ...aPlacement(), releasesHoldId: A_HOLD_ID });

    // Assert
    expect(outcome).toMatchObject({ kind: 'placed' });
    expect(steps.slice(0, 2)).toEqual(['lockQuote', `deleteHold:${A_HOLD_ID}`]);
  });

  it('throws and places nothing when a concurrent release or discard deleted the hold first', async () => {
    // Arrange
    const steps: StepLog = [];
    const transaction = new IntakeTransaction(portsDeleting(steps, false));

    // Act
    const placing = transaction.place(A_CONTEXT, { ...aPlacement(), releasesHoldId: A_HOLD_ID });

    // Assert
    await expect(placing).rejects.toBeInstanceOf(HoldAlreadyHandledError);
    expect(steps).toEqual(['lockQuote', `deleteHold:${A_HOLD_ID}`]);
  });

  it('a clean twin keeps a hold a concurrent release deleted first, so the token places no second order', async () => {
    // Arrange
    const steps: StepLog = [];
    const claim = aHoldClaim(aDraft().deviceId, 2_000);
    const transaction = new IntakeTransaction(portsDeleting(steps, false, claim));

    // Act
    const outcome = await transaction.place(A_CONTEXT, aPlacement());

    // Assert
    expect(outcome).toEqual({ kind: 'claimed', claim });
    expect(steps).toEqual(['lockQuote', 'findClaim', `deleteHold:${A_HOLD_ID}`]);
  });
});
