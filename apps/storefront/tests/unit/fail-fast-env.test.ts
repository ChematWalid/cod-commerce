import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CONFIG_ERROR_EXIT_CODE,
  CONFIG_INVALID_EVENT,
  failFastOnInvalidEnv,
  UNTRUSTED_EDGE_EVENT,
} from '../../src/boot/fail-fast-env';

/** Stands in for process.exit, which must not end the test run. */
class ExitCalled extends Error {}

const complete = {
  APP_ENV: 'production',
  NEXT_DEPLOYMENT_ID: 'abc1234',
  REDIS_URL: 'redis://v:6379',
  INTERNAL_API_URL: 'http://api:3000',
  INTERNAL_HMAC_KEYS: 'k1:change-me-internal-hmac-000000000000000000000',
  INTERNAL_HMAC_ACTIVE_KID: 'k1',
  PLATFORM_DOMAIN: 'souk.example.dz',
  // base64 of the 32-byte placeholder 'change-me-server-actions-key-000', never a real key.
  NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: 'Y2hhbmdlLW1lLXNlcnZlci1hY3Rpb25zLWtleS0wMDA=',
  STOREFRONT_TRUST_EDGE_IP: 'true',
};

/** Runs the boot check with exit and the log intercepted, and returns the one line it logged. */
function fatalLineOf(env: NodeJS.Dict<string>): Record<string, unknown> {
  const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new ExitCalled();
  });
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(() => {
    failFastOnInvalidEnv(env);
  }).toThrow(ExitCalled);
  expect(exit).toHaveBeenCalledWith(CONFIG_ERROR_EXIT_CODE);
  expect(log).toHaveBeenCalledTimes(1);
  return JSON.parse(String(log.mock.calls[0]?.[0])) as Record<string, unknown>;
}

describe('fail fast on an invalid environment', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs one structured line and exits non-zero when REDIS_URL is missing in production', () => {
    // Arrange
    const env = { ...complete, REDIS_URL: undefined };
    // Act
    const line = fatalLineOf(env);
    // Assert
    expect(line).toEqual({
      level: 'fatal',
      event: CONFIG_INVALID_EVENT,
      issues: ["REDIS_URL is required when APP_ENV is 'production'"],
    });
  });

  it('exits when INTERNAL_API_URL is missing, instead of answering 500 to every page (audit SF-1)', () => {
    // Arrange
    const env = { ...complete, INTERNAL_API_URL: undefined };
    // Act
    const line = fatalLineOf(env);
    // Assert
    expect(line['issues']).toEqual(['INTERNAL_API_URL is required']);
  });

  it('exits when INTERNAL_API_URL is malformed', () => {
    // Arrange
    const env = { ...complete, INTERNAL_API_URL: 'api:3000' };
    // Act
    const line = fatalLineOf(env);
    // Assert
    expect(line['issues']).toEqual(['INTERNAL_API_URL must be an http:// or https:// URL']);
  });

  it.each([
    ['missing', { INTERNAL_HMAC_KEYS: undefined }],
    ['short', { INTERNAL_HMAC_KEYS: 'k1:short' }],
  ])('exits when INTERNAL_HMAC_KEYS is %s, without printing the secret', (_name, change) => {
    // Act
    const line = fatalLineOf({ ...complete, ...change });
    // Assert
    expect(String(line['issues'])).toContain('INTERNAL_HMAC_KEYS');
    expect(JSON.stringify(line)).not.toContain('k1:short');
  });

  it('returns quietly with a complete config', () => {
    // Arrange
    const exit = vi.spyOn(process, 'exit');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // Act
    failFastOnInvalidEnv(complete);
    // Assert
    expect(exit).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('boots a deployed env with the edge untrusted under the override and logs one warning (#323)', () => {
    // Arrange
    const exit = vi.spyOn(process, 'exit');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const env = { ...complete, STOREFRONT_TRUST_EDGE_IP: 'false', STOREFRONT_ALLOW_UNTRUSTED_EDGE_IP: 'true' };
    // Act
    failFastOnInvalidEnv(env);
    // Assert
    expect(exit).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(warn.mock.calls[0]?.[0]))).toMatchObject({ level: 'warn', event: UNTRUSTED_EDGE_EVENT });
  });

  it('logs no warning in development, where the edge is never trusted', () => {
    // Arrange
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const env = {
      ...complete,
      APP_ENV: 'development',
      STOREFRONT_TRUST_EDGE_IP: 'false',
      STOREFRONT_ALLOW_UNTRUSTED_EDGE_IP: 'true',
    };
    // Act
    failFastOnInvalidEnv(env);
    // Assert
    expect(warn).not.toHaveBeenCalled();
  });
});
