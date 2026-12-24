import { createHmac } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { FlagAdminService, FlagSeedService } from '@cod/plugin-platform-flags';
import { INBOUND_WEBHOOK_SCHEMAS, PlatformWebhooksPlugin } from '@cod/plugin-platform-webhooks';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '@cod/plugin-tracking';
import { CarrierNoAnswerError, FLAG_KEYS } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { Logger, PluginCommonModule, VendurePlugin } from '@vendure/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { insertParcel } from '../../../carriers/tests/integration/parcel-seed';
import { CarrierYalidinePlugin } from '../../carrier-yalidine.plugin';
import { YalidineAdapter } from '../../infrastructure/yalidine.adapter';

// No test may reach the real carrier, whatever else it forgets to fake.
vi.mock('../../../carriers/infrastructure/guarded-carrier-http', () => ({
  guardedCarrierHttp: () => ({ request: () => Promise.reject(new Error('a test asked the network')) }),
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

const suite = dispatchSuite(996, {
  after: [
    TrackingPlugin,
    PlatformWebhooksPlugin.init({ internalKeys: [{ kid: 'k1', secret: 'synthetic-internal-key-000000000000000000' }] }),
    WithoutInternalGuard,
    CarrierYalidinePlugin,
  ],
  partitionedSchemas: [PARCEL_EVENT_SCHEMA, ...INBOUND_WEBHOOK_SCHEMAS],
});
const kit = dispatchKit(suite);

const SECRETS = { a: 'synthetic-webhook-secret-a', b: 'synthetic-webhook-secret-b' } as const;
const HOUR_MS = 3_600_000;
const at = (hours: number): string => new Date(Date.now() + hours * HOUR_MS).toISOString();

interface CarrierEvent {
  readonly event_id: string;
  readonly occurred_at: string;
  readonly data: { readonly tracking: string; readonly status: string; readonly reason?: string };
}
const event = (event_id: string, tracking: string, status: string, occurred_at = at(0)): CarrierEvent => ({
  event_id,
  occurred_at,
  data: { tracking, status },
});
const bodyOf = (...events: readonly CarrierEvent[]) => JSON.stringify({ type: 'parcel_status_updated', events });
const signed = (secret: string, body: string) => createHmac('sha256', secret).update(body).digest('hex');

describe('Yalidine webhooks (P5.S4)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(async () => {
    vi.spyOn(YalidineAdapter.prototype, 'validateCredentials').mockResolvedValue();
    await suite.app.get(FlagSeedService).converge();
    const flags = suite.app.get(FlagAdminService);
    for (const key of [FLAG_KEYS.inboundWebhooks, FLAG_KEYS.experimentalCarriers])
      await flags.update('test', { key, defaultEnabled: true });
  });

  /** A shipped parcel numbered `tracking` at a new Yalidine account of the business. */
  const shipped = async (label: 'a' | 'b', tracking: string, webhookSecret: string | undefined = SECRETS[label]) => {
    const business: BusinessFixture = suite.fixtures[label];
    await kit.api().asOwner(business);
    const { id: accountId, webhookKey } = await kit.api().connect({
      system: 'yalidine',
      name: `Yalidine ${tracking}`,
      ...{ autoValidate: false, writeOpeningNote: false, openingAllowed: false },
      fields: {
        ...{ apiId: 'synthetic-id', apiToken: 'synthetic-token', departureWilaya: '16' },
        ...(webhookSecret === '' ? {} : { webhookSecret }),
      },
    });
    const order = await kit.confirmed(business.stores[0]);
    const reference = `ref-${order.codOrderId}`;
    const parcelId = await insertParcel(suite.app, await kit.api().scopeOf(business), {
      ...order,
      carrierAccountId: accountId,
      batchId: '9',
      reference,
    });
    vi.spyOn(YalidineAdapter.prototype, 'createParcels').mockResolvedValueOnce([
      { kind: 'accepted', reference, trackingNumber: tracking, carrierParcelId: null, awaitingValidation: false },
    ]);
    await kit.run(parcelId, business);
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', trackingNumber: tracking });
    return { order, parcelId, accountId, webhookKey: String(webhookKey) };
  };

  const urlOf = (key: string): string => {
    const { port } = (suite.app.getHttpServer() as Server).address() as AddressInfo;
    return `http://localhost:${String(port)}/webhooks/yalidine/${key}`;
  };
  const post = async (key: string, body: string, signature: string | undefined) => {
    const answer = await fetch(urlOf(key), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(signature === undefined ? {} : { 'x-yalidine-signature': signature }),
      },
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
  const historyOf = async (parcelId: string) =>
    (
      await kit.api().sql<{
        status: string | null;
        rawStatus: string;
      }>('SELECT status, "rawStatus" FROM parcel_event WHERE "parcelId" = $1 ORDER BY id', [parcelId])
    ).map(({ status, rawStatus }) => [status, rawStatus]);
  const announced = async ({ orderId }: { orderId: string }) =>
    (
      await kit
        .api()
        .sql<{ n: number }>(
          `SELECT count(*)::int AS n FROM outbox_event WHERE topic = 'parcel.status_changed' AND payload->>'orderId' = $1`,
          [orderId],
        )
    )[0]?.n;

  it('applies one event of five deliveries, and never goes back for an older one', async () => {
    // Arrange
    const { order, parcelId, accountId, webhookKey } = await shipped('a', 'yal-replay');
    const send = (...events: CarrierEvent[]) =>
      post(webhookKey, bodyOf(...events), signed(SECRETS.a, bodyOf(...events)));
    const newer = event('evt-1', 'yal-replay', 'Sorti en livraison');

    // Act: the same delivery five times, then the same event in another envelope beside an older one
    const answers = [];
    for (let time = 0; time < 5; time += 1) answers.push(await send(newer));
    answers.push(await send(event('evt-0', 'yal-replay', 'Transfert', at(-240)), newer));
    const ends = await settled(accountId);

    // Assert
    expect(answers).toEqual(Array(6).fill(200));
    expect(ends).toEqual(['processed', 'processed']);
    expect(await historyOf(parcelId)).toEqual([['out-for-delivery', 'Sorti en livraison']]);
    expect(await announced(order)).toBe(1);
    expect(await kit.orderRowOf(order)).toMatchObject({ trackingStatus: 'out-for-delivery' });
  });

  it('delivers the order, and keeps an unknown status as the carrier wrote it', async () => {
    // Arrange
    const { order, parcelId, accountId, webhookKey } = await shipped('a', 'yal-delivered');
    const body = bodyOf(
      event('evt-1', 'yal-delivered', 'Colis scanné'),
      event('evt-2', 'yal-delivered', 'Livré'),
      event('evt-3', 'yal-made-by-hand', 'Livré'),
    );

    // Act
    const answer = await post(webhookKey, body, signed(SECRETS.a, body));

    // Assert
    expect([answer, await settled(accountId)]).toEqual([200, ['processed']]);
    expect(await historyOf(parcelId)).toEqual([
      [null, 'Colis scanné'],
      ['delivered', 'Livré'],
    ]);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Delivered', trackingStatus: 'delivered' });
  });

  /** A parcel whose create got no answer, at a new Yalidine account; the carrier has it under `tracking`. */
  const unconfirmed = async (tracking: string, label: 'a' | 'b' = 'a') => {
    const business = suite.fixtures[label];
    const made = await shipped(label, `${tracking}-earlier`);
    const order = await kit.confirmed(business.stores[0]);
    const reference = `ref-${order.codOrderId}`;
    const scope = await kit.api().scopeOf(business);
    const draft = { ...order, carrierAccountId: made.accountId, batchId: '9', reference };
    const parcelId = await insertParcel(suite.app, scope, draft);
    vi.spyOn(YalidineAdapter.prototype, 'createParcels').mockRejectedValueOnce(new CarrierNoAnswerError());
    await kit.run(parcelId, business).catch(() => undefined);
    await kit.api().sql('UPDATE parcel SET attempts = 5 WHERE id = $1', [parcelId]);
    await kit.expire(parcelId);
    await kit.reconcile();
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer' });
    const find = vi.spyOn(YalidineAdapter.prototype, 'findParcel').mockImplementation((_account, asked) =>
      Promise.resolve(
        asked === reference
          ? {
              kind: 'accepted',
              reference,
              trackingNumber: tracking,
              carrierParcelId: null,
              awaitingValidation: false,
            }
          : null,
      ),
    );
    return { order, parcelId, reference, find, webhookKey: made.webhookKey, accountId: made.accountId };
  };

  it.each([
    ['Livré', 'delivered', 'Delivered'],
    ['Retourné au vendeur', 'returned', 'Returned'],
  ])(
    'takes over a parcel it never confirmed, then applies "%s" to it once (issue 662)',
    async (word, trackingStatus, status) => {
      // Arrange
      const tracking = `yal-lost-${trackingStatus}`;
      const { order, parcelId, accountId, webhookKey } = await unconfirmed(tracking);
      const send = (id: string) => {
        const body = bodyOf(event(id, tracking, word));
        return post(webhookKey, body, signed(SECRETS.a, body));
      };

      // Act: the event, and the same event again
      await send('evt-lost');
      await settled(accountId);
      await send('evt-lost');
      await settled(accountId);

      // Assert
      expect(await kit.rowOf(parcelId)).toMatchObject({
        state: 'dispatched',
        trackingNumber: tracking,
        trackingStatus,
      });
      expect(await kit.orderRowOf(order)).toMatchObject({ status, trackingNumber: tracking });
      expect(await historyOf(parcelId)).toEqual([[trackingStatus, word]]);
      expect(await announced(order)).toBe(1);
    },
  );

  it("never looks up one business's unconfirmed parcel for another's webhook (issue 662)", async () => {
    // Arrange
    const ofA = await unconfirmed('yal-lost-of-a');
    const ofB = await shipped('b', 'yal-own-of-b');
    const body = bodyOf(event('evt-1', 'yal-lost-of-a', 'Livré'));

    // Act
    await post(ofB.webhookKey, body, signed(SECRETS.b, body));
    const ends = await settled(ofB.accountId);

    // Assert
    expect(ends).toEqual(['ignored']);
    expect(ofA.find.mock.calls.map(([, reference]) => reference)).not.toContain(ofA.reference);
    expect(await kit.rowOf(ofA.parcelId)).toMatchObject({ state: 'failed', trackingNumber: null });
  });

  it("looks up only its own business's unconfirmed parcel when both have one (issue 662)", async () => {
    // Arrange
    const ofA = await unconfirmed('yal-both-a');
    const ofB = await unconfirmed('yal-both-b', 'b');
    const body = bodyOf(event('evt-1', 'yal-both-a', 'Livré'));

    // Act: B's webhook names A's number
    await post(ofB.webhookKey, body, signed(SECRETS.b, body));
    await settled(ofB.accountId);

    // Assert
    const asked = ofB.find.mock.calls.map(([, reference]) => reference);
    expect(asked).toContain(ofB.reference);
    expect(asked).not.toContain(ofA.reference);
    expect(await kit.rowOf(ofA.parcelId)).toMatchObject({ state: 'failed', trackingNumber: null });
    expect(await kit.rowOf(ofB.parcelId)).toMatchObject({ state: 'failed', trackingNumber: null });
  });

  it('refuses a bad, foreign or missing signature and an account without a secret, logging no secret', async () => {
    // Arrange
    const { parcelId, accountId, webhookKey } = await shipped('a', 'yal-refused');
    const unset = await shipped('a', 'yal-unset', '');
    const body = bodyOf(event('evt-1', 'yal-refused', 'Livré'));
    const logged = ['info', 'warn', 'error', 'debug', 'verbose'].map((level) => vi.spyOn(Logger, level as 'info'));

    // Act
    const answers = [
      await post(webhookKey, body, signed(SECRETS.b, body)),
      await post(webhookKey, `${body} `, signed(SECRETS.a, body)),
      await post(webhookKey, body, undefined),
      await post(unset.webhookKey, body, signed('', body)),
      await post('0'.repeat(32), body, signed(SECRETS.a, body)),
    ];

    // Assert
    expect(answers).toEqual([401, 401, 401, 401, 404]);
    expect([await stored(accountId), await stored(unset.accountId), await historyOf(parcelId)]).toEqual([[], [], []]);
    const lines = JSON.stringify(logged.flatMap((spy) => spy.mock.calls));
    expect(lines).toContain(`account=${accountId} outcome=bad-signature`);
    expect(lines).toContain(`account=${unset.accountId} outcome=no-secret`);
    expect(lines).not.toMatch(/synthetic-webhook-secret|yal-refused/);
  });

  it("moves only its own business's parcel when both have the same tracking number", async () => {
    // Arrange
    const ofA = await shipped('a', 'yal-same');
    const ofB = await shipped('b', 'yal-same');
    const body = bodyOf(event('evt-1', 'yal-same', 'Livré'));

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

  it("answers the carrier's subscription check on each business's address only", async () => {
    // Arrange
    const keys = [(await shipped('a', 'yal-sub-a')).webhookKey, (await shipped('b', 'yal-sub-b')).webhookKey];
    const check = async (key: string | undefined, query: string) => {
      const answer = await fetch(`${urlOf(String(key))}?${query}`);
      return [answer.status, await answer.text()];
    };

    // Act
    const known = [
      await check(keys[0], 'subscribe=1&crc_token=tok-a'),
      await check(keys[1], 'subscribe=1&crc_token=tok-b'),
    ];
    const refused = [
      await check('0'.repeat(32), 'subscribe=1&crc_token=tok'),
      await check(keys[0], 'crc_token=tok'),
      await check(keys[0], 'subscribe=1&crc_token=%3Cb%3E'),
    ];

    // Assert
    expect(known).toEqual([
      [200, 'tok-a'],
      [200, 'tok-b'],
    ]);
    expect(refused).toEqual(Array(3).fill([404, '']));
  });

  it("still applies a suspended business's webhooks", async () => {
    // Arrange
    const { parcelId, accountId, webhookKey } = await shipped('b', 'yal-suspended');
    const { businessId } = suite.fixtures.b;
    const suspend = (status: string) =>
      kit.api().sql('UPDATE business SET status = $2 WHERE id = $1', [businessId, status]);
    const body = bodyOf(event('evt-1', 'yal-suspended', 'Transfert'));

    // Act
    await suspend('suspended');
    const answer = await post(webhookKey, body, signed(SECRETS.b, body));
    const ends = await settled(accountId);
    await suspend('active');

    // Assert
    expect([answer, ends]).toEqual([200, ['processed']]);
    expect(await kit.rowOf(parcelId)).toMatchObject({ trackingStatus: 'in-transit' });
  });
});
