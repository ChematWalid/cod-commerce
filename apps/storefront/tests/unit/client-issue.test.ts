import { STOREFRONT_RELAY_PATHS } from '@cod/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logClientIssue } from '../../src/log/client-issue';

const browserFetch = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  browserFetch.mockClear();
});

describe('logClientIssue', () => {
  it('reports a checkout failure to the api by event name alone', () => {
    // Arrange
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('window', { fetch: browserFetch });

    // Act
    logClientIssue('storefront.checkout.order_failed', new TypeError('0555 00 00 00'));

    // Assert
    expect(browserFetch).toHaveBeenCalledWith(STOREFRONT_RELAY_PATHS.clientEvents, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: '{"event":"order_failed"}',
    });
  });

  it('keeps other issues in the console only', () => {
    // Arrange
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('window', { fetch: browserFetch });

    // Act
    logClientIssue('storefront.cart.unreadable');

    // Assert
    expect(browserFetch).not.toHaveBeenCalled();
  });
});
