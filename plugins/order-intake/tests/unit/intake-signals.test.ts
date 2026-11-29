import { type ChallengeOutcome, toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { IntakeSignalsService } from '../../application/intake-signals.service';
import type { IntakeChallengePort } from '../../domain/ports/intake-guards.port';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };

/** A challenge that answers `outcome` and records the store each token was checked for. */
function challengeAnswering(outcome: ChallengeOutcome, enabled = true): IntakeChallengePort & { stores: string[] } {
  const stores: string[] = [];
  return {
    enabled,
    stores,
    verify: (_token, storeId) => {
      stores.push(storeId);
      return Promise.resolve(outcome);
    },
  };
}

const serviceWith = (challenge: IntakeChallengePort): IntakeSignalsService =>
  new IntakeSignalsService({
    buckets: {
      consumeClient: () => Promise.resolve(['RATE_LIMIT_IP']),
      consumeStore: () => Promise.resolve(['RATE_LIMIT_STORE']),
    },
    challenge,
  });

describe('the intake screening (D3410, D3413)', () => {
  it('holds a failed Turnstile and checks the token against the signed store', async () => {
    // Arrange
    const challenge = challengeAnswering('failed');

    // Act
    const screening = await serviceWith(challenge).challenge(SCOPE, 'synthetic-token');

    // Assert
    expect(screening).toEqual({ holdReasons: ['TURNSTILE_FAILED'], signals: [] });
    expect(challenge.stores).toEqual([SCOPE.storeId]);
  });

  it.each([
    ['an unavailable provider', challengeAnswering('unavailable'), 'synthetic-token', 'TURNSTILE_UNAVAILABLE'],
    ['a missing token', challengeAnswering('passed'), undefined, 'TURNSTILE_MISSING'],
    ['a disabled challenge', challengeAnswering('passed', false), 'synthetic-token', 'TURNSTILE_DISABLED'],
  ])('only records a signal for %s', async (_case, challenge, token, signal) => {
    // Arrange
    const service = serviceWith(challenge);

    // Act
    const screening = await service.challenge(SCOPE, token);

    // Assert
    expect(screening).toEqual({ holdReasons: [], signals: [signal] });
  });

  it('records nothing for a passing token', async () => {
    // Arrange
    const service = serviceWith(challengeAnswering('passed'));

    // Act
    const screening = await service.challenge(SCOPE, 'synthetic-token');

    // Assert
    expect(screening).toEqual({ holdReasons: [], signals: [] });
  });

  it('answers the client buckets that are over as hold reasons', async () => {
    // Arrange
    const service = serviceWith(challengeAnswering('passed'));

    // Act
    const overBuckets = await service.consumeClientBuckets(SCOPE, 'device-1', { ip: '198.51.100.7', signer: 'test' });

    // Assert
    expect(overBuckets).toEqual(['RATE_LIMIT_IP']);
  });

  it('answers an over store bucket as a hold reason', async () => {
    // Arrange
    const service = serviceWith(challengeAnswering('passed'));

    // Act
    const overStore = await service.consumeStoreBucket(SCOPE);

    // Assert
    expect(overStore).toEqual(['RATE_LIMIT_STORE']);
  });
});
