import { describe, expect, it } from 'vitest';
import { REQUOTE_MARGIN_MS } from '../../src/checkout/constants';
import type { LiveQuoteSnapshot } from '../../src/checkout/live-quote';
import { isHeldQuoteFresh, isTokenFresh } from '../../src/checkout/token-freshness';
import { publicQuoteFixture } from '../support/storefront-fixtures';

const MINUTE = 60_000;
const SERVER_NOW = Date.parse('2026-11-28T10:00:00.000Z');
const EXPIRES_AT = SERVER_NOW + 15 * MINUTE;

/** A quote held since `receivedAt` (device clock), issued at `SERVER_NOW` (server clock) for 15 minutes. */
function held(receivedAt: number): LiveQuoteSnapshot {
  return {
    status: 'ready',
    quote: publicQuoteFixture({ expiresAt: new Date(EXPIRES_AT).toISOString() }),
    body: { lines: [{ variantId: '6001', quantity: 2 }] },
    receivedAt,
    serverDate: new Date(SERVER_NOW).toUTCString(),
  };
}

describe('quote token freshness', () => {
  it.each([-10 * MINUTE, 0, 10 * MINUTE])(
    'keeps a token received a minute ago fresh on a device clock skewed by %d ms',
    (skew) => {
      // Arrange: the device clock differs from the server's by `skew`, for both readings.
      const receivedAt = SERVER_NOW + skew;
      // Act
      const fresh = isTokenFresh({
        expiresAt: EXPIRES_AT,
        serverDate: SERVER_NOW,
        receivedAt,
        now: receivedAt + MINUTE,
      });
      // Assert
      expect(fresh).toBe(true);
    },
  );

  it.each([-10 * MINUTE, 0, 10 * MINUTE])(
    'calls a token with less than the margin left stale on a device clock skewed by %d ms',
    (skew) => {
      const receivedAt = SERVER_NOW + skew;
      const now = receivedAt + 15 * MINUTE - REQUOTE_MARGIN_MS + 1;
      expect(isTokenFresh({ expiresAt: EXPIRES_AT, serverDate: SERVER_NOW, receivedAt, now })).toBe(false);
    },
  );

  it('calls a token with exactly the margin left fresh', () => {
    const now = SERVER_NOW + 15 * MINUTE - REQUOTE_MARGIN_MS;
    expect(isTokenFresh({ expiresAt: EXPIRES_AT, serverDate: SERVER_NOW, receivedAt: SERVER_NOW, now })).toBe(true);
  });

  it('calls an unreadable time stale', () => {
    expect(isTokenFresh({ expiresAt: Number.NaN, serverDate: SERVER_NOW, receivedAt: 0, now: 0 })).toBe(false);
  });

  it('reads the held quote expiry and the answer Date header', () => {
    // Arrange: a device clock 10 minutes ahead of the server.
    const receivedAt = SERVER_NOW + 10 * MINUTE;
    // Act + Assert
    expect(isHeldQuoteFresh(held(receivedAt), receivedAt + MINUTE)).toBe(true);
    expect(isHeldQuoteFresh(held(receivedAt), receivedAt + 14.5 * MINUTE)).toBe(false);
  });

  it.each<[string, Partial<LiveQuoteSnapshot>]>([
    ['no Date header', { serverDate: null }],
    ['no arrival time', { receivedAt: null }],
    ['no quote', { quote: null }],
    ['an unsigned quote', { quote: publicQuoteFixture({ quoteToken: null, expiresAt: null }) }],
  ])('calls a held quote with %s stale', (_name, change) => {
    expect(isHeldQuoteFresh({ ...held(SERVER_NOW), ...change }, SERVER_NOW)).toBe(false);
  });
});
