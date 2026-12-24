import { CarrierRateLimitedError, CarrierUnavailableError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { SYSTEMS } from '../../domain/systems';
import {
  accountOf,
  made,
  METHODS,
  ORIGIN,
  OTHER_ORIGIN,
  parcelOf,
  rejected,
  resultOf,
  ROUTES,
  settled,
  world,
} from '../fixtures/ecotrack-world';
import { WILAYAS_ROUTE } from '../fixtures/places';

const accountAt = (baseUrl: string) => accountOf({ config: { baseUrl } });

/** Where every method of an account at `baseUrl` sends its requests. */
async function originsAskedFrom(baseUrl: string, w = world()): Promise<string[]> {
  for (const { run } of METHODS) await settled(run(w, accountAt(baseUrl)));
  return [...new Set(w.site.asked.map(({ url }) => url.origin))];
}

describe('an address the token must not go to', () => {
  it.each([
    '',
    'carrier.example',
    '//carrier.example',
    'http://carrier.example',
    'ftp://carrier.example',
    'javascript:alert(1)',
    'https://127.0.0.1',
    'https://127.0.0.1.',
    'https://127.1',
    'https://10.0.0.1',
    'https://169.254.169.254',
    'https://8.8.8.8',
    'https://2130706433',
    'https://0177.0.0.1',
    'https://017700000001',
    'https://0x7f000001',
    'https://0x7f.0.0.1',
    'https://127%2E0%2E0%2E1',
    'https://[::1]',
    'https://[::ffff:127.0.0.1]',
    'https://[::ffff:7f00:1]',
    'https://localhost',
    'https://localhost.',
    'https://LOCALHOST/api',
    'https://api.localhost',
    'https://metadata.google.internal',
    'https://api.internal.',
    'https://printer.local',
    'https://carrier',
    'https://carrier.',
    'https://user@carrier.example',
    'https://user:pass@carrier.example',
    'https://@carrier.example',
    'https://carrier.example@127.0.0.1',
    'https://carrier.example:8443',
    'https://carrier.example:443',
    'https://carrier.example:',
    'https://carrier.example\\@other.example',
    'https://carrier.example\\other.example',
    'https:\\\\carrier.example',
    'https:carrier.example',
    'https:///carrier.example',
    'https://carrier.example%2Fother.example',
    'https://carrier.example%3A8443',
    ' https://carrier.example',
    'https://carrier.example\n',
    'https://carr\tier.example',
    'https://１２７.0.0.1',
    'https://①②⑦.0.0.1',
    'https://127。0。0。1',
    'https://localhost。',
  ])('gets nothing: %j', async (baseUrl) => {
    expect(await originsAskedFrom(baseUrl)).toEqual([]);
  });

  it('is a carrier that cannot be reached, and a parcel that surely was not sent', async () => {
    // Arrange
    const { site, adapter, create } = world();
    const account = accountAt('https://127.0.0.1');

    // Act and assert
    await expect(adapter.validateCredentials(account, site.call)).rejects.toStrictEqual(new CarrierUnavailableError());
    expect(await create(parcelOf(), account)).toEqual([rejected('places-unreadable')]);
  });
});

describe('an address with something after its host', () => {
  it.each([
    [`${ORIGIN}/`, ORIGIN],
    [`${ORIGIN}/other/../api?next=${OTHER_ORIGIN}`, ORIGIN],
    [`${ORIGIN}//other.example`, ORIGIN],
    [`${ORIGIN}/\\other.example`, ORIGIN],
    [`${ORIGIN}/@other.example`, ORIGIN],
    [`${ORIGIN}?@other.example`, ORIGIN],
    [`${ORIGIN}#@other.example`, ORIGIN],
    ['https://CARRIER.example', ORIGIN],
    ['https://ｃarrier.example', ORIGIN],
    ['https://carrier\u00AD.example', ORIGIN],
    ['https://carrier.example.', 'https://carrier.example.'],
    ['https://carriér.example', new URL('https://carriér.example').origin],
  ])('sends %j only to the origin %s, under the path of the API', async (baseUrl, origin) => {
    // Arrange
    const w = world();

    // Act and assert
    expect(await originsAskedFrom(baseUrl, w)).toEqual([origin]);
    expect(w.site.asked.every(({ url }) => url.pathname.startsWith('/api/v1/'))).toBe(true);
  });
});

describe('a company with its own address', () => {
  it.each(Object.entries(SYSTEMS).filter(([, { origin }]) => origin !== null))(
    '%s ignores one smuggled into its config',
    async (system, settings) => {
      // Arrange
      const w = world({ system, settings });

      // Act and assert
      expect(await originsAskedFrom(OTHER_ORIGIN, w)).toEqual([settings.origin]);
    },
  );
});

describe('an account whose address changed', () => {
  it('reads the lists of the new server', async () => {
    // Arrange
    const { site, create } = world();
    site.on(ROUTES.create, resultOf(made));

    // Act
    for (const origin of [ORIGIN, ORIGIN, OTHER_ORIGIN]) await create(parcelOf(), accountAt(origin));

    // Assert
    const lists = site.asked.filter(({ method, url }) => `${method} ${url.pathname}` === WILAYAS_ROUTE);
    expect(lists.map(({ url }) => url.origin)).toEqual([ORIGIN, OTHER_ORIGIN]);
  });

  it('does not wait out the pause the old server asked for', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(ROUTES.check, ({ url }) => (url.origin === ORIGIN ? { status: 429 } : { json: { success: true } }));
    const check = (origin: string) => adapter.validateCredentials(accountAt(origin), site.call);

    // Act and assert
    await expect(check(ORIGIN)).rejects.toBeInstanceOf(CarrierRateLimitedError);
    await expect(check(ORIGIN)).rejects.toMatchObject({ notSent: true });
    await expect(check(OTHER_ORIGIN)).resolves.toBeUndefined();
  });
});
