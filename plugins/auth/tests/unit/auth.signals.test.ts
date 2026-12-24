import { type MeterProvider, metrics } from '@opentelemetry/api';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OtelAuthSignals } from '../../infrastructure/auth.signals';

const added: { name: string; value: number; labels: unknown }[] = [];

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({
      createCounter: (name: string) => ({
        add: (value: number, labels: unknown) => added.push({ name, value, labels }),
      }),
    }),
  } as unknown as MeterProvider);
});

beforeEach(() => {
  added.length = 0;
});

describe('OtelAuthSignals', () => {
  it('counts each flow once with bounded labels', () => {
    // Arrange
    const signals = new OtelAuthSignals();

    // Act
    signals.login('locked');
    signals.registration('email_taken');
    signals.oauth('google', 'provider_failed');
    signals.emailDelivery('verification', 'failed');

    // Assert
    expect(added).toEqual([
      { name: 'auth_logins_total', value: 1, labels: { result: 'locked' } },
      { name: 'auth_registrations_total', value: 1, labels: { result: 'email_taken' } },
      { name: 'auth_oauth_total', value: 1, labels: { provider: 'google', result: 'provider_failed' } },
      { name: 'auth_email_deliveries_total', value: 1, labels: { kind: 'verification', result: 'failed' } },
    ]);
  });

  it('starts every series at 0, so the first failure shows', () => {
    // Act
    new OtelAuthSignals().onApplicationBootstrap();

    // Assert
    expect(added.every((point) => point.value === 0)).toBe(true);
    expect(added).toContainEqual({ name: 'auth_logins_total', value: 0, labels: { result: 'locked' } });
    expect(added).toContainEqual({
      name: 'auth_email_deliveries_total',
      value: 0,
      labels: { kind: 'password-reset', result: 'failed' },
    });
  });

  it('runs the traced work and passes its error through', async () => {
    // Act and Assert
    await expect(new OtelAuthSignals().traced('auth.email.send', () => Promise.resolve(3))).resolves.toBe(3);
    await expect(
      new OtelAuthSignals().traced('auth.email.send', () => Promise.reject(new RangeError('x'))),
    ).rejects.toBeInstanceOf(RangeError);
  });
});
