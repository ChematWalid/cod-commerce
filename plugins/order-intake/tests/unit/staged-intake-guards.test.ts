import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { IntakeScreeningUnavailableError } from '../../domain/errors';
import { intakeGuardsFor } from '../../infrastructure/staged-intake-guards';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const OPTIONS = { redisUrl: 'redis://localhost:6379', appEnv: 'test' };

describe('the intake guards until the buckets and Turnstile are wired (Task 9)', () => {
  it('fails every submit closed when the accept-all stand-in is not asked for', async () => {
    // Arrange
    const guards = intakeGuardsFor(OPTIONS);

    // Act
    const consuming = guards.consumeBuckets(SCOPE, 'device-1', '198.51.100.7');

    // Assert
    await expect(consuming).rejects.toBeInstanceOf(IntakeScreeningUnavailableError);
  });

  it('passes every submit when a test environment asks for the accept-all stand-in', async () => {
    // Arrange
    const guards = intakeGuardsFor({ ...OPTIONS, acceptAllScreening: true });

    // Act
    const overBuckets = await guards.consumeBuckets(SCOPE, 'device-1', '198.51.100.7');
    const challenge = await guards.challenge(SCOPE, undefined);

    // Assert
    expect(overBuckets).toEqual([]);
    expect(challenge.holdReasons).toEqual([]);
  });
});
