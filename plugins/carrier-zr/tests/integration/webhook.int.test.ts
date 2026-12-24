import { createHmac, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { CarrierAdapterKit } from '@cod/plugin-carriers';
import { FlagAdminService, FlagSeedService } from '@cod/plugin-platform-flags';
import { INBOUND_WEBHOOK_SCHEMAS, PlatformWebhooksPlugin } from '@cod/plugin-platform-webhooks';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '@cod/plugin-tracking';
import { type CarrierHttpRequest, FLAG_KEYS } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { Logger, PluginCommonModule, VendurePlugin } from '@vendure/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { insertParcel } from '../../../carriers/tests/integration/parcel-seed';
import { CarrierZrPlugin } from '../../carrier-zr.plugin';
import { bodiesOf, FakeCarrierSite, guid, listed } from '../fixtures/fake-zr';
import { commune, hub, wilaya, WORKFLOWS } from '../fixtures/places';

/** The carrier: no test may reach the real one, so every request of the platform's client comes here. */
const site = new FakeCarrierSite();
vi.mock('../../../carriers/infrastructure/guarded-carrier-http', () => ({
  guardedCarrierHttp: () => ({
    request: (url: string, request: CarrierHttpRequest) => site.call.http.request(url, request),
  }),
}));

/** Takes the gateway's internal-only guard away again: these tests place orders behind the stand-in signature. */
@VendurePlugin({
  imports: [PluginCommonModule],
  configuration: (config) => {
    const { apiOptions } = config;
    apiOptions.middleware = apiOptions.middleware.filter(
      ({ route, beforeListen }) => beforeListen !== true || route === '/webhooks',
    );
    return config;
  },
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a Vendure plugin is a decorated class
class WithoutInternalGuard {}

const suite = dispatchSuite(1009, {
  after: [
    TrackingPlugin,
    PlatformWebhooksPlugin.init({ internalKeys: [{ kid: 'k1', secret: 'synthetic-internal-key-000000000000000000' }] }),
    WithoutInternalGuard,
    CarrierZrPlugin,
  ],
  partitionedSchemas: [PARCEL_EVENT_SCHEMA, ...INBOUND_WEBHOOK_SCHEMAS],
});
const kit = dispatchKit(suite);

const secretOf = (label: string) => `whsec_${Buffer.from(`synthetic-webhook-key-${label}`).toString('base64')}`;
const SECRETS = { a: secretOf('a'), b: secretOf('b') } as const;
const BULK = '/api/v1/parcels/bulk';
const SEARCH = 'POST /api/v1/parcels/search';
const HOUR_MS = 3_600_000;
const at = (hours: number): string => new Date(Date.now() + hours * HOUR_MS).toISOString();

const bodyOf = (trackingNumber: string, state: string, changedAt = at(0)) =>
  JSON.stringify({
    eventType: 'parcel.state.updated',
    occurredAt: changedAt,
    data: { trackingNumber, state: { name: state }, isReturn: false, lastStateUpdateAt: changedAt },
  });
const signed = (secret: string, body: string, id: string = randomUUID()): Record<string, string> => {
  const timestamp = String(Math.floor(Date.now() / 1_000));
  const key = Buffer.from(secret.replace('whsec_', ''), 'base64');
  const signature = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
  return { 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': `v1,${signature}` };
};

/** The carrier knows the order's wilaya and commune, and numbers the next parcel `tracking`. */
async function carrierFor(order: ConfirmedOrder, tracking: string): Promise<void> {
  const { wilayaCode, communeOns } = await kit.orderRowOf(order);
  const province = await suite.app.get(CarrierAdapterKit).places.provinceOf(String(wilayaCode));
  const town = province?.towns?.find(({ codeOns }) => codeOns === Number(communeOns));
  if (province === undefined || town === undefined) throw new Error('the order goes to no known place');
  const places = [
    wilaya(Number(province.code), province.name),
    commune(town.codeOns, Number(province.code), town.name),
  ];
  site
    .on('POST /api/v1/territories/search', listed(places))
    .on('POST /api/v1/hubs/search', listed([hub(9001, town.codeOns)]))
    .on('POST /api/v1/workflows/search', listed(WORKFLOWS))
    .on(`POST ${BULK}`, ({ body }) => {
      const [parcel] = (body as { parcels: { externalId: string }[] }).parcels;
      const made = { parcelId: guid(1), trackingNumber: tracking, externalId: parcel?.externalId };
      return { json: { successes: [made], failures: [] } };
    });
}

/** An order of the business whose parcel waits for its first job, at a new ZR Express account. */
async function waitingParcel(label: 'a' | 'b', tracking: string, webhookSecret: string = SECRETS[label]) {
  const business: BusinessFixture = suite.fixtures[label];
  const order = await kit.confirmed(business.stores[0]);
  await carrierFor(order, tracking);
  await kit.api().asOwner(business);
  const { id: accountId, webhookKey } = await kit.api().connect({
    system: 'zr-express',
    name: `ZR ${tracking}`,
    ...{ autoValidate: true, writeOpeningNote: false, openingAllowed: false },
    fields: {
      ...{ apiKey: 'synthetic-key', tenantId: 'synthetic-tenant' },
      ...(webhookSecret === '' ? {} : { webhookSecret }),
    },
  });
  const reference = `ref-${order.codOrderId}`;
  const scope = await kit.api().scopeOf(business);
  const draft = { ...order, carrierAccountId: accountId, batchId: '9', reference };
  const parcelId = await insertParcel(suite.app, scope, draft);
  return { business, order, reference, parcelId, accountId, webhookKey: String(webhookKey) };
}

/** {@link waitingParcel}, dispatched through the real adapter. */
async function shipped(...args: Parameters<typeof waitingParcel>) {
  const parcel = await waitingParcel(...args);
  await kit.run(parcel.parcelId, parcel.business);
  expect(await kit.rowOf(parcel.parcelId)).toMatchObject({ state: 'dispatched', trackingNumber: args[1] });
  return parcel;
}

const post = async (key: string, body: string, headers: Record<string, string>): Promise<number> => {
  const { port } = (suite.app.getHttpServer() as Server).address() as AddressInfo;
  const answer = await fetch(`http://localhost:${String(port)}/webhooks/zr-express/${key}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });
  return answer.status;
};
const stored = (accountId: string) =>
  kit
    .api()
    .sql<{ status: string }>('SELECT status FROM inbound_webhook WHERE "accountId" = $1 ORDER BY id', [accountId]);
/** The ends of the account's stored webhooks, once the worker is through with all of them. */
const settled = (accountId: string): Promise<string[]> =>
  vi.waitFor(
    async () => {
      const ends = (await stored(accountId)).map(({ status }) => status);
      expect(ends.length).toBeGreaterThan(0);
      expect(ends).not.toContain('received');
      return ends;
    },
    { timeout: 60_000, interval: 100 },
  );
const historyOf = async (parcelId: string): Promise<(string | null)[][]> =>
  (
    await kit.api().sql<{
      status: string | null;
      rawStatus: string;
    }>('SELECT status, "rawStatus" FROM parcel_event WHERE "parcelId" = $1 ORDER BY id', [parcelId])
  ).map(({ status, rawStatus }) => [status, rawStatus]);

describe('ZR Express, from dispatch to delivered (P5.S6)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(async () => {
    await suite.app.get(FlagSeedService).converge();
    const flags = suite.app.get(FlagAdminService);
    for (const key of [FLAG_KEYS.inboundWebhooks, FLAG_KEYS.experimentalCarriers])
      await flags.update('test', { key, defaultEnabled: true });
  });

  it('dispatches an order, follows it on the road, and delivers it', async () => {
    // Arrange
    const { order, reference, parcelId, accountId, webhookKey } = await shipped('a', 'zr-delivered');

    // Act
    const answers = [];
    for (const state of ['sortie_en_livraison', 'livre']) {
      const body = bodyOf('zr-delivered', state);
      answers.push(await post(webhookKey, body, signed(SECRETS.a, body)));
      await settled(accountId);
    }

    // Assert
    expect(answers).toEqual([200, 200]);
    expect(await historyOf(parcelId)).toEqual([
      ['out-for-delivery', 'sortie_en_livraison'],
      ['delivered', 'livre'],
    ]);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Delivered', trackingStatus: 'delivered' });
    expect(bodiesOf(site, 'POST', BULK).at(-1)).toMatchObject({ parcels: [{ externalId: reference }] });
  });

  it('finds a parcel whose create got no answer instead of making a second one', async () => {
    // Arrange
    const { business, reference, parcelId } = await waitingParcel('a', 'zr-lost');
    const before = bodiesOf(site, 'POST', BULK).length;
    const row = { id: guid(1), trackingNumber: 'zr-lost', externalId: reference, state: { name: 'pret_a_expedier' } };
    site.on(`POST ${BULK}`, { status: 502 }).on(SEARCH, listed([row]));

    // Act
    await expect(kit.run(parcelId, business)).rejects.toThrow();
    await kit.run(parcelId, business);

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', trackingNumber: 'zr-lost' });
    expect(bodiesOf(site, 'POST', BULK)).toHaveLength(before + 1);
  });

  it('applies one event of five deliveries, and never goes back for an older one', async () => {
    // Arrange
    const { parcelId, accountId, webhookKey } = await shipped('a', 'zr-replay');
    const newer = bodyOf('zr-replay', 'sortie_en_livraison');
    const older = bodyOf('zr-replay', 'vers_wilaya', at(-240));
    const headers = signed(SECRETS.a, newer);

    // Act
    const answers = [];
    for (let time = 0; time < 5; time += 1) answers.push(await post(webhookKey, newer, headers));
    await settled(accountId);
    answers.push(await post(webhookKey, older, signed(SECRETS.a, older)));

    // Assert
    expect(answers).toEqual(Array(6).fill(200));
    expect(await settled(accountId)).toHaveLength(2);
    expect(await historyOf(parcelId)).toEqual([['out-for-delivery', 'sortie_en_livraison']]);
  });

  it('refuses a bad, foreign or missing signature and an account without a secret, logging no secret', async () => {
    // Arrange
    const { parcelId, accountId, webhookKey } = await shipped('a', 'zr-refused');
    const unset = await shipped('a', 'zr-unset', '');
    const body = bodyOf('zr-refused', 'livre');
    const logged = ['info', 'warn', 'error', 'debug', 'verbose'].map((level) => vi.spyOn(Logger, level as 'info'));

    // Act
    const answers = [
      await post(webhookKey, body, signed(SECRETS.b, body)),
      await post(webhookKey, `${body} `, signed(SECRETS.a, body)),
      await post(webhookKey, body, {}),
      await post(unset.webhookKey, body, signed(SECRETS.a, body)),
      await post('0'.repeat(32), body, signed(SECRETS.a, body)),
    ];

    // Assert
    expect(answers).toEqual([401, 401, 401, 401, 404]);
    expect([await stored(accountId), await stored(unset.accountId), await historyOf(parcelId)]).toEqual([[], [], []]);
    const lines = JSON.stringify(logged.flatMap((spy) => spy.mock.calls));
    expect(lines).toContain(`account=${accountId} outcome=bad-signature`);
    expect(lines).toContain(`account=${unset.accountId} outcome=no-secret`);
    expect(lines).not.toMatch(/whsec_|zr-refused/);
  });

  it("moves only its own business's parcel when both have the same tracking number", async () => {
    // Arrange
    const ofA = await shipped('a', 'zr-same');
    const ofB = await shipped('b', 'zr-same');
    const body = bodyOf('zr-same', 'livre');

    // Act: A's webhook, and A's signature on B's address
    const own = await post(ofA.webhookKey, body, signed(SECRETS.a, body));
    const crossed = await post(ofB.webhookKey, body, signed(SECRETS.a, body));
    await settled(ofA.accountId);

    // Assert
    expect([own, crossed]).toEqual([200, 401]);
    expect(await kit.rowOf(ofA.parcelId)).toMatchObject({ trackingStatus: 'delivered' });
    expect(await kit.rowOf(ofB.parcelId)).toMatchObject({ trackingStatus: 'to-desk' });
    expect(await stored(ofB.accountId)).toEqual([]);
  });
});
