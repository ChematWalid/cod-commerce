import type { RuntimeVendureConfig } from '@vendure/core';
import { afterEach, describe, expect, it } from 'vitest';
import { guardInternalPrefixes, PlatformInternalAuthPlugin } from '../../platform-internal-auth.plugin';

const KEY = { kid: 'k1', secret: 'synthetic-internal-key-000000000000000000' };

const serverConfig = (): RuntimeVendureConfig =>
  ({ apiOptions: { shopApiPath: 'shop-api', middleware: [] } }) as unknown as RuntimeVendureConfig;

describe('PlatformInternalAuthPlugin', () => {
  afterEach(() => {
    PlatformInternalAuthPlugin.options = undefined;
  });

  it('guards every internal prefix before the routes of the app', () => {
    PlatformInternalAuthPlugin.init({ internalKeys: [KEY] });

    const { middleware } = guardInternalPrefixes(serverConfig()).apiOptions;

    expect(middleware.map(({ route, beforeListen }) => [route, beforeListen])).toEqual([
      ['/shop-api', true],
      ['/store', true],
      ['/_internal', true],
    ]);
  });

  it.each([
    ['no options', undefined],
    ['an empty list of keys', { internalKeys: [] }],
  ])('stops the server from starting with %s, instead of leaving the doors open', (_what, options) => {
    PlatformInternalAuthPlugin.options = options;

    expect(() => guardInternalPrefixes(serverConfig())).toThrow('at least one internal key');
  });
});
