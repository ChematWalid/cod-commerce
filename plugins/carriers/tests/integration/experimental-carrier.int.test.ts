import { FlagAdminService, FlagSeedService } from '@cod/plugin-platform-flags';
import {
  CARRIER_ACCOUNT_ERROR_CODES as C,
  type CarrierCatalogueView,
  CARRIER_ROUTES as R,
  FLAG_KEYS,
} from '@cod/shared';
import { type BusinessFixture, createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CARRIER_ADAPTER_REGISTRAR, type CarrierAdapterRegistrar } from '../../index';
import { FakeCarrier } from '../fixtures/fake-carrier';
import { BOOT_TIMEOUT_MS, carriersKit, carriersTestEnvironment, pathOf, TEST_TIMEOUT_MS } from './carriers-kit';
import { connectBody } from './endpoint-registry';

const SYSTEM = 'maystro';
const STAFF = 'staff-1';

const { server, adminClient } = carriersTestEnvironment(972);
const experimental = new FakeCarrier({ system: SYSTEM, experimental: true });
let fixtures: TwoBusinesses;
let kit: ReturnType<typeof carriersKit>;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  await server.app.get(FlagSeedService).converge();
  server.app.get<CarrierAdapterRegistrar>(CARRIER_ADAPTER_REGISTRAR).register(experimental);
  fixtures = await createTwoBusinesses(adminClient);
  kit = carriersKit(server.app, adminClient);
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

/** The system's status in the catalogue of the signed-in business. */
async function statusShown(): Promise<string | undefined> {
  const { body } = await kit.rest('GET', R.catalogue);
  const { families } = body as unknown as CarrierCatalogueView;
  return families.flatMap(({ systems }) => systems).find(({ key }) => key === SYSTEM)?.status;
}

const override = ({ businessId }: BusinessFixture) =>
  ({ key: FLAG_KEYS.experimentalCarriers, scope: 'business', scopeId: businessId }) as const;

describe('an experimental carrier behind the platform flag (D5403, D5404)', { timeout: TEST_TIMEOUT_MS }, () => {
  it("opens for the business staff allowed only, and leaves that business's account usable once closed", async () => {
    // Arrange: staff allow business A only
    const { a, b } = fixtures;
    const flags = server.app.get(FlagAdminService);
    await flags.setOverride(STAFF, { ...override(a), enabled: true });

    // Act: B is refused, and nothing it typed reaches the carrier
    await kit.asOwner(b);
    const refused = await kit.rest('POST', R.accounts, connectBody({ system: SYSTEM }));

    // Assert
    expect(refused).toMatchObject({ status: 422, body: { code: C.SYSTEM_UNAVAILABLE } });
    expect(experimental.checked).toEqual([]);
    expect(await statusShown()).toBe('coming_soon');

    // Act: A connects
    await kit.asOwner(a);
    expect(await statusShown()).toBe('available');
    const { id } = await kit.connect(connectBody({ system: SYSTEM }));
    await flags.removeOverride(STAFF, override(a));

    // Assert: closed again, the account takes no new credential but still lists and can be removed
    expect(await statusShown()).toBe('coming_soon');
    const renewed = await kit.rest('PATCH', pathOf(R.account, id), { fields: { token: 'synthetic-token-two' } });
    expect(renewed).toMatchObject({ status: 422, body: { code: C.SYSTEM_UNAVAILABLE } });
    expect((await kit.rest('GET', R.accounts)).body).toEqual([expect.objectContaining({ id, system: SYSTEM })]);
    expect((await kit.rest('DELETE', pathOf(R.account, id))).status).toBe(204);
  });
});
