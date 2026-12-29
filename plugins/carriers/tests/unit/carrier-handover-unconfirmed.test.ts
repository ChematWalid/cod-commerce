import { CARRIER_LIMITS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { loginStampOf } from '../../domain/login-stamp';
import type { ParcelRecord } from '../../domain/parcel';
import { handoverOf, LOGIN, secondsAgo } from './handover-world';

describe('CarrierHandover of an order that is no longer confirmed (R23)', () => {
  const asked = (secondsSince: number): Partial<ParcelRecord> => ({
    ...{ callStartedAt: secondsAgo(secondsSince), attempts: 1, inputHash: 'v1', loginStamp: loginStampOf(LOGIN) },
  });

  it.each(['Cancelled', 'Pending'] as const)('creates nothing once it is %s', async (status) => {
    // Arrange
    const { run, adapter, steps } = handoverOf({ status });

    // Act
    const result = await run();

    // Assert
    expect(result).toEqual({ kind: 'failed', reason: 'notConfirmed', detail: null, callStartedAt: null });
    expect([adapter.creates, steps]).toEqual([[], []]);
  });

  it('creates nothing either when the carrier has none of an earlier call, which then is over', async () => {
    // Arrange
    const row = asked(CARRIER_LIMITS.createGraceSeconds);
    const { run, adapter } = handoverOf({ kind: 'finds', status: 'Cancelled', row });

    // Act
    const result = await run();

    // Assert
    expect(result).toEqual({ kind: 'failed', reason: 'notConfirmed', detail: null, callStartedAt: null });
    expect([adapter.finds, adapter.creates]).toEqual([1, []]);
  });

  it.each(['finds', 'idempotent'] as const)(
    'leaves an earlier call in doubt with a carrier that %s and proves nothing by "none"',
    async (kind) => {
      // Arrange
      const row = asked(CARRIER_LIMITS.createGraceSeconds);
      const { run, adapter } = handoverOf({ kind, isNoneProof: false, status: 'Cancelled', row });

      // Act
      const result = await run();

      // Assert
      expect(result).toMatchObject({ kind: 'failed', callStartedAt: row.callStartedAt });
      expect(adapter.creates).toEqual([]);
    },
  );

  it('makes no second parcel on a "none" that is no proof', async () => {
    // Arrange
    const row = asked(CARRIER_LIMITS.createGraceSeconds);
    const { run, adapter } = handoverOf({ kind: 'finds', isNoneProof: false, row });

    // Act
    const result = await run();

    // Assert
    expect(result).toMatchObject({ kind: 'failed', reason: 'carrierNoAnswer', callStartedAt: row.callStartedAt });
    expect([adapter.finds, adapter.creates]).toEqual([1, []]);
  });

  it('still waits for the word on an earlier call that may yet make the parcel', async () => {
    // Act
    const result = await handoverOf({ kind: 'finds', status: 'Cancelled', row: asked(35) }).run();

    // Assert
    expect(result).toMatchObject({ kind: 'later', why: 'create_grace', callStartedAt: secondsAgo(35) });
  });
});
