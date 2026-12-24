import { createHmac } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { FlagAdminService, FlagSeedService } from '@cod/plugin-platform-flags';
import { INBOUND_WEBHOOK_SCHEMAS, PlatformWebhooksPlugin } from '@cod/plugin-platform-webhooks';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '@cod/plugin-tracking';
import { FLAG_KEYS } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { expect, vi } from 'vitest';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { insertParcel } from '../../../carriers/tests/integration/parcel-seed';
import { CarrierYalidinePlugin } from '../../carrier-yalidine.plugin';
import { YalidineAdapter } from '../../infrastructure/yalidine.adapter';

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

export const SECRETS = { a: 'synthetic-webhook-secret-a', b: 'synthetic-webhook-secret-b' } as const;
const HOUR_MS = 3_600_000;
export const at = (hours: number): string => new Date(Date.now() + hours * HOUR_MS).toISOString();

export interface CarrierEvent {
  readonly event_id: string;
  readonly occurred_at: string;
  readonly data: { readonly tracking: string; readonly status: string; readonly reason?: string };
}
export const event = (event_id: string, tracking: string, status: string, occurred_at = at(0)): CarrierEvent => ({
  event_id,
  occurred_at,
  data: { tracking, status },
});
export const bodyOf = (...events: readonly CarrierEvent[]) => JSON.stringify({ type: 'parcel_status_updated', events });
export const signed = (secret: string, body: string) => createHmac('sha256', secret).update(body).digest('hex');

type Kit = ReturnType<typeof dispatchKit>;
type ConfirmedOrder = Awaited<ReturnType<Kit['confirmed']>>;

/** A parcel the carrier accepted, and the account it left from. */
export interface ShippedParcel {
  readonly order: ConfirmedOrder;
  readonly parcelId: string;
  readonly accountId: string;
  readonly webhookKey: string;
}

/** Named, since the declarations of the kits it is made of cannot be inferred from this package. */
export interface WebhookWorld {
  readonly suite: ReturnType<typeof dispatchSuite>;
  readonly kit: Kit;
  readonly enable: () => Promise<void>;
  readonly shipped: (label: 'a' | 'b', tracking: string, webhookSecret?: string) => Promise<ShippedParcel>;
  readonly urlOf: (key: string) => string;
  readonly post: (key: string, body: string, signature: string | undefined) => Promise<number>;
  readonly stored: (accountId: string) => Promise<readonly { status: string }[]>;
  readonly settled: (accountId: string) => Promise<string[]>;
  readonly historyOf: (parcelId: string) => Promise<(string | null)[][]>;
  readonly announced: (order: { orderId: string }) => Promise<number | undefined>;
}

/** The world of the files that post Yalidine webhooks; each of them mocks the carrier's network itself. */
export function webhookWorld(workerId: number): WebhookWorld {
  const suite = dispatchSuite(workerId, {
    after: [
      TrackingPlugin,
      PlatformWebhooksPlugin.init({
        internalKeys: [{ kid: 'k1', secret: 'synthetic-internal-key-000000000000000000' }],
      }),
      WithoutInternalGuard,
      CarrierYalidinePlugin,
    ],
    partitionedSchemas: [PARCEL_EVENT_SCHEMA, ...INBOUND_WEBHOOK_SCHEMAS],
  });
  const kit = dispatchKit(suite);

  const enable = async (): Promise<void> => {
    vi.spyOn(YalidineAdapter.prototype, 'validateCredentials').mockResolvedValue();
    await suite.app.get(FlagSeedService).converge();
    const flags = suite.app.get(FlagAdminService);
    for (const key of [FLAG_KEYS.inboundWebhooks, FLAG_KEYS.experimentalCarriers])
      await flags.update('test', { key, defaultEnabled: true });
  };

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

  return { suite, kit, enable, shipped, urlOf, post, stored, settled, historyOf, announced };
}
