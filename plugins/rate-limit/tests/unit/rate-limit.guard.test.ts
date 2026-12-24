import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type MeterProvider, metrics } from '@opentelemetry/api';
import { beforeAll, describe, expect, it } from 'vitest';
import { ClientIpResolver } from '../../api/client-ip.resolver';
import { RATE_LIMIT_METADATA } from '../../api/rate-limit.metadata';
import { RateLimitGuard } from '../../api/rate-limit.guard';
import { RateLimitedError } from '../../api/rate-limited.error';
import type { RateLimitDecision } from '../../domain/decision';
import type { RateLimitPolicyName } from '../../domain/policies';
import { RateLimiter } from '../../domain/rate-limiter';

class RecordingLimiter extends RateLimiter {
  readonly consumed: [RateLimitPolicyName, string][] = [];

  constructor(private readonly decision: RateLimitDecision) {
    super();
  }

  override consume(policy: RateLimitPolicyName, key: string): Promise<RateLimitDecision> {
    this.consumed.push([policy, key]);
    return Promise.resolve(this.decision);
  }

  consumeRule = () => Promise.reject(new Error('unused'));
  refund = () => Promise.reject(new Error('unused'));
  lockout = () => Promise.reject(new Error('unused'));
  hold = () => Promise.reject(new Error('unused'));
  isLocked = () => Promise.reject(new Error('unused'));
  clearLockout = () => Promise.reject(new Error('unused'));
}

const limitedHandler = (): void => undefined;
const unlimitedHandler = (): void => undefined;
const catalogReadHandler = (): void => undefined;
Reflect.defineMetadata(RATE_LIMIT_METADATA, 'subdomain-ip', limitedHandler);
Reflect.defineMetadata(RATE_LIMIT_METADATA, 'storefront-read', catalogReadHandler);

const restContext = (handler: () => void, request: object = { ip: '203.0.113.5', headers: {} }): ExecutionContext =>
  ({
    getHandler: () => handler,
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({}) }),
  }) as unknown as ExecutionContext;

const guardWith = (limiter: RateLimiter): RateLimitGuard =>
  new RateLimitGuard(new Reflector(), limiter, new ClientIpResolver(''));

const decided: { name: string; labels: unknown }[] = [];

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({
      createCounter: (name: string) => ({ add: (_n: number, labels: unknown) => decided.push({ name, labels }) }),
    }),
  } as unknown as MeterProvider);
});

describe('RateLimitGuard decisions counter (S5)', () => {
  it.each([
    [true, 'allowed'],
    [false, 'denied'],
  ])('counts allowed=%s as %s under the handler policy, never the key', async (allowed, result) => {
    // Arrange
    decided.length = 0;
    const limiter = new RecordingLimiter({ allowed, retryAfterSeconds: 3, exhausted: false });

    // Act
    await guardWith(limiter)
      .canActivate(restContext(limitedHandler))
      .catch(() => undefined);

    // Assert
    expect(decided).toEqual([{ name: 'rate_limit_decisions_total', labels: { policy: 'subdomain-ip', result } }]);
  });
});

describe('RateLimitGuard', () => {
  it('consumes the handler policy, keyed by the client address, and lets an allowed request through', async () => {
    // Arrange
    const limiter = new RecordingLimiter({ allowed: true, retryAfterSeconds: 0, exhausted: false });

    // Act
    const result = await guardWith(limiter).canActivate(restContext(limitedHandler));

    // Assert
    expect(result).toBe(true);
    expect(limiter.consumed).toEqual([['subdomain-ip', '203.0.113.5']]);
  });

  it('refuses with RATE_LIMITED and the wait when the limiter denies', async () => {
    // Arrange
    const limiter = new RecordingLimiter({ allowed: false, retryAfterSeconds: 7, exhausted: true });

    // Act
    const attempt = guardWith(limiter).canActivate(restContext(limitedHandler));

    // Assert
    await expect(attempt).rejects.toThrow(RateLimitedError);
    await expect(attempt).rejects.toMatchObject({ code: 'RATE_LIMITED', extensions: { retryAfterSeconds: 7 } });
  });

  it('limits a signed catalog render without a client address by key id and store under storefront-render', async () => {
    // Arrange
    const limiter = new RecordingLimiter({ allowed: true, retryAfterSeconds: 0, exhausted: false });
    const request = { ip: '10.0.0.7', headers: {}, internalAuth: { kid: 'storefront-1', storeId: '42' } };

    // Act
    await guardWith(limiter).canActivate(restContext(catalogReadHandler, request));

    // Assert
    expect(limiter.consumed).toEqual([['storefront-render', 'internal:storefront-1:42']]);
  });

  it('keeps a strict handler policy for a signed request without a client address', async () => {
    // Arrange
    const limiter = new RecordingLimiter({ allowed: true, retryAfterSeconds: 0, exhausted: false });
    const request = { ip: '10.0.0.7', headers: {}, internalAuth: { kid: 'storefront-1' } };

    // Act
    await guardWith(limiter).canActivate(restContext(limitedHandler, request));

    // Assert
    expect(limiter.consumed).toEqual([['subdomain-ip', '10.0.0.7']]);
  });

  it('limits a signed buyer request by the buyer address under the handler policy', async () => {
    // Arrange
    const limiter = new RecordingLimiter({ allowed: true, retryAfterSeconds: 0, exhausted: false });
    const request = { ip: '10.0.0.7', headers: {}, internalAuth: { kid: 'storefront-1', clientIp: '198.51.100.4' } };

    // Act
    await guardWith(limiter).canActivate(restContext(limitedHandler, request));

    // Assert
    expect(limiter.consumed).toEqual([['subdomain-ip', '198.51.100.4']]);
  });

  it('ignores a handler without a policy', async () => {
    // Arrange
    const limiter = new RecordingLimiter({ allowed: false, retryAfterSeconds: 7, exhausted: true });

    // Act
    const result = await guardWith(limiter).canActivate(restContext(unlimitedHandler));

    // Assert
    expect(result).toBe(true);
    expect(limiter.consumed).toEqual([]);
  });
});
