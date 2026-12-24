import { CARRIER_LIMITS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { loginStampOf } from '../../domain/login-stamp';
import { handoverOf, LOGIN, secondsAgo } from './handover-world';

describe('CarrierHandover, after an outage before anything was asked of the carrier (issue 716)', () => {
  const failure = { kind: 'unavailable', notSent: true } as const;

  it.each([
    [0, 15],
    [3, 120],
  ])('waits after try %s for %s s, with nothing marked as sent', async (attempts, delaySeconds) => {
    // Act
    const result = await handoverOf({ failure, row: { attempts } }).run();

    // Assert
    expect(result).toEqual({ kind: 'later', why: 'not_reached', delaySeconds, callStartedAt: null });
  });

  it('ends after its last call as unavailable, which the merchant may send again', async () => {
    // Act
    const result = await handoverOf({ failure, row: { attempts: 4 } }).run();

    // Assert
    expect(result).toEqual({ kind: 'failed', reason: 'carrierUnavailable', detail: null, callStartedAt: null });
  });

  it.each([1, 4])('keeps the mark of an earlier create that may be out, after try %s', async (attempts) => {
    // Arrange
    const callStartedAt = secondsAgo(CARRIER_LIMITS.createGraceSeconds);
    const row = { attempts, callStartedAt, loginStamp: loginStampOf(LOGIN) };

    // Act
    const result = await handoverOf({ kind: 'finds', failure, row }).run();

    // Assert
    expect(result).toMatchObject({ callStartedAt });
  });
});
