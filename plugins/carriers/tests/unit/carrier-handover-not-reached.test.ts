import { CARRIER_LIMITS, CarrierUnavailableError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { NOT_REACHED_DELAY_SECONDS } from '../../domain/constants';
import { loginStampOf } from '../../domain/login-stamp';
import { failing } from '../fixtures/dispatching-carrier';
import { handoverOf, LOGIN, NOW, secondsAgo } from './handover-world';

describe('CarrierHandover, after an outage before anything was asked of the carrier (issue 716)', () => {
  const failure = { kind: 'unavailable', notSent: true } as const;
  const breakerOpen = { kind: 'breaker_open' } as const;

  it.each([0, 1, 4])('never waits for an open breaker once it was asked for, after try %s', async (attempts) => {
    // Arrange: the carrier may have the parcel, so a person decides, as before
    const callStartedAt = secondsAgo(CARRIER_LIMITS.createGraceSeconds);
    const row = { attempts, callStartedAt, loginStamp: loginStampOf(LOGIN) };

    // Act
    const result = await handoverOf({ kind: 'finds', failure: breakerOpen, row }).run();

    // Assert
    expect(result).toEqual({ kind: 'failed', reason: 'carrierUnavailable', detail: null, callStartedAt });
  });

  it.each([
    ['not_reached', failure, 0],
    ['not_reached', failure, 3],
    ['breaker_open', breakerOpen, 0],
    ['breaker_open', breakerOpen, 3],
  ] as const)('waits as %s, with nothing marked as sent (%j after try %s)', async (why, down, attempts) => {
    // Act
    const result = await handoverOf({ failure: down, row: { attempts } }).run();

    // Assert
    const delaySeconds = NOT_REACHED_DELAY_SECONDS;
    expect(result).toEqual({ kind: 'later', why, delaySeconds, callStartedAt: null });
  });

  it.each([failure, breakerOpen])('ends after its fifth try as unavailable (%j)', async (failure) => {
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

  it('puts the mark of an earlier create back, though this one had already saved its own', async () => {
    // Arrange: the carrier has none, so a new create starts, and finds the carrier down before it sends anything
    const callStartedAt = secondsAgo(CARRIER_LIMITS.createGraceSeconds);
    const row = { attempts: 1, callStartedAt, loginStamp: loginStampOf(LOGIN) };
    const world = handoverOf({ kind: 'finds', row });
    world.adapter.script[0] = failing(new CarrierUnavailableError({ notSent: true }));

    // Act
    const result = await world.run();

    // Assert
    expect(world.row.callStartedAt).toEqual(NOW);
    expect(result).toMatchObject({ kind: 'later', why: 'not_reached', callStartedAt });
  });
});
