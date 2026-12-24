import { CarrierCalls } from '@cod/plugin-carriers';
import { FlagAdminService, FlagSeedService } from '@cod/plugin-platform-flags';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '@cod/plugin-tracking';
import { CARRIER_ACCOUNT_ERROR_CODES as C, CARRIER_ROUTES as R, FLAG_KEYS, WILAYA_CODES } from '@cod/shared';
import { ConfigService, type Injector, Logger, NoopLogger } from '@vendure/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeCarrierSite } from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';
import { RecordingLogger } from '../../../carriers/tests/fixtures/recording-logger';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { CarrierEcotrackPlugin } from '../../carrier-ecotrack.plugin';
import { type Asked, ORIGIN, OTHER_ORIGIN, parcelOf, type Reply, ROUTES } from '../fixtures/ecotrack-world';
import { withPlaces } from '../fixtures/places';

const site = withPlaces(new FakeCarrierSite());
// Every request of the whole server ends at the fake: no test may reach a real carrier.
vi.mock('../../../carriers/infrastructure/guarded-carrier-http', () => ({
  guardedCarrierHttp: () => site.call.http,
}));

const suite = dispatchSuite(999, {
  after: [TrackingPlugin, CarrierEcotrackPlugin],
  partitionedSchemas: [PARCEL_EVENT_SCHEMA],
});
const kit = dispatchKit(suite);

const TOKENS = { a: 'synthetic-token-a', b: 'synthetic-token-b' } as const;
type Label = keyof typeof TOKENS;
const ALGER_CENTRE = 1601;
const POLL_TASK = 'carrier-poll-tick';
const PRICE_TASK = 'carrier-price-sync';

const bearer = (token: string) => `Bearer ${token}`;
const connection = (system: string, fields: Readonly<Record<string, string>>, autoValidate = false) => ({
  ...{ system, fields, autoValidate, name: `Account of ${system}` },
  ...{ writeOpeningNote: false, openingAllowed: false },
});
const generic = (label: Label, autoValidate = false) =>
  connection('ecotrack', { baseUrl: ORIGIN, apiToken: TOKENS[label] }, autoValidate);
const sentTo = (route: string): Asked[] =>
  site.asked.filter(({ method, url }) => `${method} ${url.pathname}` === route);

interface SentOrders {
  readonly orders: Readonly<Record<string, { readonly reference: string }>>;
}
/** The carrier takes every parcel, under this one number. */
const takenAs =
  (tracking: string) =>
  ({ body }: Asked): Reply => {
    const sent = Object.values((body as SentOrders).orders);
    return {
      json: { results: Object.fromEntries(sent.map(({ reference }) => [reference, { success: true, tracking }])) },
    };
  };

/** One run of a scheduled task, as the scheduler starts it. */
async function runTask(id: string): Promise<void> {
  const task = suite.app.get(ConfigService).schedulerOptions.tasks.find((candidate) => candidate.id === id);
  if (task === undefined) throw new Error(`no task ${id}`);
  // `get` is all a task asks of its injector.
  const injector = suite.app as unknown as Injector;
  await task.options.execute({ injector, scheduledContext: undefined as never, params: {} });
}

/** A parcel dispatched by the owner through the API and its job, at a new account of theirs. */
async function shipped(label: Label, tracking: string, autoValidate = false) {
  const business = suite.fixtures[label];
  await kit.api().asOwner(business);
  const { id: accountId } = await kit.api().connect(generic(label, autoValidate));
  const order = await kit.confirmed(business.stores[0]);
  site.on(ROUTES.create, takenAs(tracking));
  const { failures } = await kit.dispatch({ ids: [order.codOrderId], agentId: accountId });
  expect(failures).toEqual([]);
  const parcelId = kit.jobs[0]?.parcelId ?? '';
  await kit.run(parcelId, business);
  expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', trackingNumber: tracking });
  return { order, parcelId };
}

/** Waits until the poll's job, on its real queue, has moved the parcel to `status`. */
const untilAt = (parcelId: string, status: string): Promise<void> =>
  vi.waitFor(
    async () => {
      expect(await kit.rowOf(parcelId)).toMatchObject({ trackingStatus: status });
    },
    { timeout: 60_000, interval: 100 },
  );

let logs: RecordingLogger;

beforeAll(async () => {
  await suite.app.get(FlagSeedService).converge();
  const experimental = { key: FLAG_KEYS.experimentalCarriers, defaultEnabled: true };
  await suite.app.get(FlagAdminService).update('test', experimental);
});

beforeEach(() => {
  site.asked.length = 0;
  site.on(ROUTES.check, { json: { success: true } }).on(ROUTES.validate, { json: { success: true } });
  logs = new RecordingLogger();
  Logger.useLogger(logs);
});

// After every flow: the token is in the address of two requests, so any logged address would show it.
afterEach(() => {
  Logger.useLogger(new NoopLogger());
  expect(logs.lines.filter((line) => line.includes('synthetic-token'))).toEqual([]);
});

describe('connecting an Ecotrack account (P5.S5)', { timeout: TEST_TIMEOUT_MS }, () => {
  const post = (body: object) => kit.api().rest('POST', R.accounts, body);

  it('asks for an address and a token on the generic system, and for a token only on a brand', async () => {
    // Arrange
    await kit.api().asOwner(suite.fixtures.a);
    const apiToken = TOKENS.a;

    // Act
    const incomplete = await post(connection('ecotrack', {}));
    const addressed = await post(connection('dhd', { apiToken, baseUrl: ORIGIN }));
    const connected = [await post(generic('a')), await post(connection('dhd', { apiToken }))];

    // Assert
    expect(incomplete).toMatchObject({ status: 400, body: { code: C.FIELDS_INVALID } });
    expect(incomplete.body['fields']).toEqual([
      { field: 'baseUrl', problem: 'required' },
      { field: 'apiToken', problem: 'required' },
    ]);
    expect(addressed).toMatchObject({ status: 400, body: { fields: [{ field: 'baseUrl', problem: 'unknown' }] } });
    expect(connected.map(({ status }) => status)).toEqual([201, 201]);
    expect(sentTo(ROUTES.check).map(({ url }) => url.origin)).toEqual([ORIGIN, 'https://platform.dhd-dz.com']);
  });

  it.each(['http://carrier.example', 'https://10.0.0.1', 'https://localhost', 'https://carrier.internal'])(
    'refuses the address %s and sends the token nowhere',
    async (baseUrl) => {
      // Arrange
      await kit.api().asOwner(suite.fixtures.a);

      // Act
      const refused = await post(connection('ecotrack', { baseUrl, apiToken: TOKENS.a }));

      // Assert
      expect(refused).toMatchObject({ status: 400, body: { fields: [{ field: 'baseUrl', problem: 'format' }] } });
      expect(site.asked).toEqual([]);
    },
  );

  it('asks for the token again before it goes to another address, and never answers it', async () => {
    // Arrange
    await kit.api().asOwner(suite.fixtures.a);
    const connected = await post(generic('a'));
    const path = pathOf(R.account, String(connected.body['id']));
    const patch = (fields: object) => kit.api().rest('PATCH', path, { fields });

    // Act
    const moved = await patch({ baseUrl: OTHER_ORIGIN });
    const checks = sentTo(ROUTES.check).length;
    const retyped = await patch({ baseUrl: OTHER_ORIGIN, apiToken: TOKENS.b });
    const answers = [
      connected,
      moved,
      retyped,
      await kit.api().rest('GET', path),
      await kit.api().rest('GET', R.accounts),
    ];

    // Assert
    expect(moved).toMatchObject({ status: 400, body: { fields: [{ field: 'apiToken', problem: 'required' }] } });
    expect(checks).toBe(1);
    expect(retyped).toMatchObject({ status: 200, body: { credentials: { apiToken: { isSet: true, last4: 'en-b' } } } });
    const { url, headers } = sentTo(ROUTES.check)[1] ?? {};
    expect([url?.origin, headers?.['authorization']]).toEqual([OTHER_ORIGIN, bearer(TOKENS.b)]);
    for (const { text } of answers) expect(text).not.toContain('synthetic-token');
    // The recorder works, so the check after each test proves something.
    expect(logs.lines.some((line) => line.includes('carriers.account.credentials_checked'))).toBe(true);
  });
});

describe('an Ecotrack parcel (P5.S5)', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    [true, 'to-desk', 1],
    [false, 'awaiting-validation', 0],
  ])('with auto-validate %s starts at %s, and a poll delivers its order', async (autoValidate, stage, validations) => {
    // Arrange
    const tracking = `ECO-${stage}`;
    site.on(ROUTES.statuses, { json: { data: { [tracking]: { status: 'livre_non_encaisse', activity: [] } } } });

    // Act
    const { order, parcelId } = await shipped('a', tracking, autoValidate);
    const sent = await kit.rowOf(parcelId);
    await runTask(POLL_TASK);
    await untilAt(parcelId, 'delivered');

    // Assert
    expect(sent).toMatchObject({ trackingStatus: stage });
    expect(sentTo(ROUTES.create).map(({ body }) => body)).toMatchObject([
      { orders: { '0': { reference: sent['reference'], commune: 'Alger-Centre', code_wilaya: 16, type: 1 } } },
    ]);
    expect(sentTo(ROUTES.validate)).toHaveLength(validations);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Delivered', trackingStatus: 'delivered' });
  });

  // Through the guarded call and not a dispatch: no order says yet that it is an exchange (`parcelInputOf`).
  it('is sent as an exchange with the goods to take back', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await kit.api().asOwner(a);
    const { id } = await kit.api().connect(generic('a'));
    site.on(ROUTES.create, takenAs('ECO-exchange'));
    const parcel = parcelOf({
      storeId: a.stores[0].id,
      recipient: { ...parcelOf().recipient, communeOns: ALGER_CENTRE },
      exchangeOf: { reference: '9000', trackingNumber: 'ECO-old', carrierParcelId: null },
      exchangeGoods: 'Montre x1',
    });

    // Act
    const result = await suite.app
      .get(CarrierCalls)
      .call(await kit.api().scopeOf(a), id, (adapter, account, call) => adapter.createParcels(account, [parcel], call));

    // Assert
    expect(result).toMatchObject({ ok: true, value: [{ kind: 'accepted', trackingNumber: 'ECO-exchange' }] });
    expect(sentTo(ROUTES.create)[0]?.body).toMatchObject({
      orders: { '0': { type: 2, produit_a_recuperer: 'Montre x1' } },
    });
  });

  it("moves only on what its own business's account is told, when two have the same tracking number", async () => {
    // Arrange: A's account hears "delivered", B's hears "on its way"
    const ofA = await shipped('a', 'ECO-same');
    const ofB = await shipped('b', 'ECO-same');
    site.on(ROUTES.statuses, ({ headers }) => {
      const status = headers['authorization'] === bearer(TOKENS.a) ? 'livre_non_encaisse' : 'vers_wilaya';
      return { json: { data: { 'ECO-same': { status, activity: [] } } } };
    });

    // Act
    await runTask(POLL_TASK);
    await Promise.all([untilAt(ofA.parcelId, 'delivered'), untilAt(ofB.parcelId, 'in-transit')]);

    // Assert
    expect(await kit.orderRowOf(ofA.order)).toMatchObject({ status: 'Delivered' });
    expect(await kit.orderRowOf(ofB.order)).toMatchObject({ status: 'Shipped', trackingStatus: 'in-transit' });
  });
});

describe('the prices of an Ecotrack account (P5.S5)', { timeout: TEST_TIMEOUT_MS }, () => {
  const FIELDS = `id rates { provinceCode homePrice deskPrice baseHomePrice baseDeskPrice }
    communeRates { codeOns homePrice baseHomePrice }`;
  interface Group {
    readonly id: string;
    readonly rates: readonly { readonly provinceCode: string }[];
    readonly communeRates: readonly object[];
  }
  /** The fee group an operation answers the signed-in owner; a refusal fails the test. */
  const groupOf = async (query: string, variables: object): Promise<Group> => {
    const { body, text } = await kit.api().rest('POST', '/admin-api', { query, variables });
    const [group] = Object.values((body['data'] ?? {}) as Record<string, Group | null>);
    if (group === undefined || group === null) throw new Error(text);
    return group;
  };

  it('become the bases of its fee group, under the prices the merchant typed for a wilaya and a commune', async () => {
    // Arrange: 650 home everywhere and 450 in Alger Centre are the merchant's; 400 to a desk in Alger is the default
    await kit.api().asOwner(suite.fixtures.a);
    const { id: carrierId } = await kit.api().connect(generic('a'));
    const enabled = { deliveryEnabled: true, deskEnabled: true };
    const rates = WILAYA_CODES.map((provinceCode) => ({ provinceCode, homePrice: 650, deskPrice: 400, ...enabled }));
    const input = { name: 'Synced', carrierId, rates };
    const overweight = { chargeOverweight: false, overweightAllowanceKg: 5, overweightRate: 50 };
    const { id } = await groupOf(
      `mutation ($input: DeliveryFeeGroupInput!) { createDeliveryFeeGroup(input: $input) { ${FIELDS} } }`,
      { input: { ...input, ...overweight } },
    );
    await groupOf(
      `mutation ($id: String!, $rows: [DeliveryFeeCommuneRateInput!]!) {
        setDeliveryFeeCommuneRates(groupId: $id, provinceCode: "16", rows: $rows) { ${FIELDS} }
      }`,
      { id, rows: [{ codeOns: ALGER_CENTRE, homePrice: 450 }] },
    );
    site.on(ROUTES.fees, { json: { livraison: [{ wilaya_id: 16, tarif: '700', tarif_stopdesk: '460' }] } });

    // Act
    await runTask(PRICE_TASK);

    // Assert
    const after = await groupOf(`query ($id: String!) { deliveryFeeGroup(id: $id) { ${FIELDS} } }`, { id });
    expect(sentTo(ROUTES.fees)).toHaveLength(1);
    expect(after.rates.find(({ provinceCode }) => provinceCode === '16')).toMatchObject({
      ...{ homePrice: 650, baseHomePrice: 700 },
      ...{ deskPrice: 460, baseDeskPrice: 460 },
    });
    expect(after.communeRates).toEqual([expect.objectContaining({ codeOns: ALGER_CENTRE, homePrice: 450 })]);
  });
});
