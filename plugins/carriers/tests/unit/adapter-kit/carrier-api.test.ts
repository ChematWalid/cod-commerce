import { CarrierAuthError, type CarrierAccountView, CarrierRateLimitedError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { clientWith, FakeCarrierSite } from '../../fixtures/adapter-kit/fake-carrier-site';

const ON_ONE = 'https://one.example.dz';
const ON_TWO = 'https://two.example.dz';
const LISTS = { path: 'lists', operation: 'places', schema: z.object({ from: z.string() }), ttlMs: 60_000 } as const;

const accountAt = (host: string): CarrierAccountView => ({
  accountId: '1',
  system: 'typed',
  autoValidate: false,
  credentials: { token: 'synthetic-token' },
  config: { host },
});

/** The client of a carrier whose merchants type their own host. */
const typedHostClient = (isLoginRefused?: (json: unknown) => boolean) =>
  clientWith({
    system: 'typed',
    baseUrl: ({ config }) => config['host'] ?? '',
    headersOf: ({ credentials }) => ({ authorization: credentials['token'] ?? '' }),
    ...(isLoginRefused === undefined ? {} : { isLoginRefused }),
  }).api;

describe('the client of a carrier whose accounts have their own host', () => {
  it('keeps nothing of the old host once the address changes', async () => {
    // Arrange
    const site = new FakeCarrierSite().on('GET /lists', ({ url }) => ({ json: { from: url.origin } }));
    const api = typedHostClient();

    // Act
    const answers = [];
    for (const host of [ON_ONE, ON_ONE, ON_TWO]) answers.push(await api.remember(accountAt(host), LISTS, site.call));

    // Assert
    expect(answers.map(({ from }) => from)).toEqual([ON_ONE, ON_ONE, ON_TWO]);
    expect(site.asked).toHaveLength(2);
  });

  it('holds back only the host that asked for a pause', async () => {
    // Arrange
    const site = new FakeCarrierSite().on('GET /lists', ({ url }) =>
      url.origin === ON_ONE ? { status: 429 } : { json: { from: url.origin } },
    );
    const api = typedHostClient();
    await expect(api.remember(accountAt(ON_ONE), LISTS, site.call)).rejects.toBeInstanceOf(CarrierRateLimitedError);

    // Act and assert
    await expect(api.remember(accountAt(ON_ONE), LISTS, site.call)).rejects.toMatchObject({ notSent: true });
    await expect(api.remember(accountAt(ON_TWO), LISTS, site.call)).resolves.toEqual({ from: ON_TWO });
  });
});

describe('a carrier that answers 200 to a wrong login', () => {
  it('is read as refusing the login, not as unreadable', async () => {
    // Arrange
    const site = new FakeCarrierSite().on('GET /lists', { json: { message: 'INVALID_TOKEN' } });
    const api = typedHostClient((json) => JSON.stringify(json).includes('INVALID_TOKEN'));

    // Act and assert
    await expect(api.remember(accountAt(ON_ONE), LISTS, site.call)).rejects.toBeInstanceOf(CarrierAuthError);
  });
});
