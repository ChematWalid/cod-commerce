import { CARRIER_LIMITS, CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { loginStampOf } from '../../domain/login-stamp';
import type { ParcelRecord } from '../../domain/parcel';
import { answering } from '../fixtures/dispatching-carrier';

import { handoverOf, LOGIN, NOW, secondsAgo } from './handover-world';

describe('CarrierHandover, a parcel the carrier already had (issue 691)', () => {
  const GRACE = CARRIER_LIMITS.createGraceSeconds;
  const lost = { callStartedAt: secondsAgo(GRACE), attempts: 1, loginStamp: loginStampOf(LOGIN) };

  /** A first create with no answer, then the order as it is now asked again, answered "duplicate, here it is". */
  async function duplicateAfter(inputHash: string | null, row: Partial<ParcelRecord> = lost) {
    const world = handoverOf({ kind: 'finds', row: { ...row, inputHash } });
    world.adapter.script[0] = answering({ alreadyExisted: true });
    return { ...world, result: await world.run() };
  }

  it('is not accepted when the order changed since the create that made it', async () => {
    // Act
    const { result, steps } = await duplicateAfter('an earlier version');

    // Assert
    expect(result).toMatchObject({ kind: 'failed', reason: 'carrierNoAnswer', detail: 'outdated' });
    expect(steps).not.toContain('accept');
  });

  it('is not accepted by the next run either: the new version is not saved for it', async () => {
    // Arrange: the create after the edit ends unclear, say a lookup that failed after "duplicate"
    const unclear = handoverOf({ kind: 'finds', row: { ...lost, inputHash: 'an earlier version' } });
    unclear.adapter.script[0] = () => Promise.reject(new CarrierNoAnswerError());
    await unclear.run();
    const next = handoverOf({ kind: 'finds', row: unclear.row });
    next.adapter.parcels.push({ input: { reference: 'r1' } as never, trackingNumber: 'T-1' });

    // Act
    const result = await next.run();

    // Assert
    expect(unclear.row.inputHash).toBeNull();
    expect(result).toMatchObject({ kind: 'failed', reason: 'carrierNoAnswer', detail: 'outdated' });
  });

  it('is not accepted once the order is edited back: the create of the edit may have made the parcel', async () => {
    // Arrange: made or not at the first amount, asked again at another one with no answer, then edited back
    const first = handoverOf();
    await first.run();
    const edited = handoverOf({ kind: 'finds', row: { ...lost, inputHash: 'an earlier version' } });
    edited.adapter.script[0] = () => Promise.reject(new CarrierNoAnswerError());
    await edited.run();

    // Act
    const { result } = await duplicateAfter(edited.row.inputHash);

    // Assert
    expect(result).toMatchObject({ kind: 'failed', reason: 'carrierNoAnswer', detail: 'outdated' });
  });

  it('is accepted when the order is as it was', async () => {
    // Arrange
    const first = handoverOf();
    await first.run();

    // Act
    const { result } = await duplicateAfter(first.row.inputHash);

    // Assert
    expect(result).toEqual({ kind: 'accepted' });
  });

  it('is kept as maybe at the carrier when we knew of no create before', async () => {
    // Act
    const { result } = await duplicateAfter(null, {});

    // Assert
    expect(result).toEqual({ kind: 'failed', reason: 'carrierNoAnswer', detail: 'outdated', callStartedAt: NOW });
  });

  it('is judged the same from a carrier that dedupes and does not say so', async () => {
    // Act
    const result = await handoverOf({
      kind: 'finds',
      capabilities: { idempotentReference: true },
      row: { ...lost, inputHash: 'an earlier version' },
    }).run();

    // Assert
    expect(result).toMatchObject({ kind: 'failed', detail: 'outdated' });
  });
});
