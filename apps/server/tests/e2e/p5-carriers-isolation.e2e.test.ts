import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RandomAssetNamingStrategy } from '@cod/plugin-auth';
import { CatalogImportPlugin } from '@cod/plugin-catalog-import';
import { GeoSeedService } from '@cod/plugin-geo';
import { FlagSeedService } from '@cod/plugin-platform-flags';
import { DISPATCH_ROUTES, type PermissionKey } from '@cod/shared';
import { parseInternalKeys } from '@cod/shared/internal-auth';
import { AssetServerPlugin, PresetOnlyStrategy } from '@vendure/asset-server-plugin';
import { TransactionalConnection } from '@vendure/core';
import { createTestEnvironment } from '@vendure/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ASSET_ROUTE } from '../../src/config/asset-storage.config';
import {
  CARRIER_SWEEP,
  directions,
  named,
  probes,
  type CarrierCall,
  type Label,
  LABELS,
  theOther,
  type Refusal,
  type SweptCarrierRoute,
  UNKNOWN_ROWS,
} from '../isolation/carriers-sweep';
import { expectYalidineClosed } from '../isolation/experimental-carrier';
import { type Caller, type Exchange, IsolationHttp, type MatrixRequest } from '../isolation/http';
import { asOwner, type SeededCarriers, seedCarriers, shapeOf } from '../isolation/carriers-world';
import type { IntakeWorldPorts } from '../isolation/intake-world';
import { ownChannel, victimChannel } from '../isolation/matrix';
import { storeLimitedMember } from '../isolation/spam-world';
import { storefrontBodyOf, storefrontHeadersOf, storefrontMethodOf } from '../isolation/storefront-run';
import { buildWorld, type BusinessWorld, type World } from '../isolation/world';
import {
  afterE2eInit,
  buildE2eConfig,
  E2E_INITIAL_DATA,
  e2eBullPrefix,
  e2eEnv,
  removeBullKeys,
} from './support/e2e-config';
import { E2E_PORTS } from './support/ports';
import { sendRaw } from './support/signed-request';

const SUITE = 'p5-carriers-isolation';
const PORT = E2E_PORTS.p5CarriersIsolation;
const ENV = { PLATFORM_DEMO_HANDLERS: 'true' };
const PASSWORD = 'synthetic-isolation-password';
/** Every key a carriers route asks for, and what reaching an order needs. */
const EVERY_GRANT: readonly PermissionKey[] = [
  'delivery.carriers.view',
  'delivery.carriers.connect',
  'delivery.carriers.edit',
  'delivery.carriers.delete',
  'orders.dispatch',
  'orders.view',
  'orders.view-all',
];
/** Text no answer may carry: SQL, entity names, stacks (D2136). */
const INTERNALS = [/\bselect\b.+\bfrom\b/i, /QueryFailedError/, /EntityNotFound/, /\bat .+\.(?:js|ts):\d+/];

/**
 * P5.S1's isolation matrix: every carriers route (`carriers-sweep.ts`), as business A against B and B against A. A
 * foreign id answers exactly like an unknown one, a list shows only the caller's rows, nothing of either business is
 * written, a member without the permission is refused, and a member of the business's other store reaches nothing of
 * the first.
 */
describe('P5 isolation: carriers accounts, batches and parcels stay inside their business and stores', () => {
  const env = e2eEnv({ env: ENV });
  const { server } = createTestEnvironment(buildE2eConfig({}, { suite: SUITE, port: PORT, env: ENV }));
  // CI's integration job runs no Garage: logos go to a local folder and exports to memory, as in P4's suite.
  AssetServerPlugin.init({
    route: ASSET_ROUTE,
    assetUploadDir: mkdtempSync(join(tmpdir(), 'cod-carriers-isolation-assets-')),
    namingStrategy: new RandomAssetNamingStrategy(),
    imageTransformStrategy: new PresetOnlyStrategy({ defaultPreset: 'medium' }),
  });
  CatalogImportPlugin.init({ objectStorage: { kind: 'memory' }, linkScraper: 'fixture', appEnv: env.APP_ENV });
  const http = new IsolationHttp(`http://localhost:${String(PORT)}`);
  const sql = <T>(statement: string, parameters: unknown[] = []) =>
    server.app.get(TransactionalConnection).rawConnection.query<T>(statement, parameters);
  const key = parseInternalKeys(env.INTERNAL_HMAC_KEYS).find(
    (candidate) => candidate.kid === env.INTERNAL_HMAC_ACTIVE_KID,
  );
  const ports: IntakeWorldPorts = {
    app: () => server.app,
    send: (call) => {
      if (key === undefined) throw new Error('INTERNAL_HMAC_KEYS holds no active signing key');
      return sendRaw({
        port: PORT,
        method: storefrontMethodOf(call),
        path: call.path,
        host: `api.${env.PLATFORM_DOMAIN}`,
        headers: storefrontHeadersOf(key, call),
        body: storefrontBodyOf(call),
      });
    },
  };
  let world: World;
  const rows = {} as Record<Label, SeededCarriers>;
  const secondStoreMembers = {} as Record<Label, Caller>;
  let before: unknown;

  const send = (
    method: MatrixRequest['method'],
    call: CarrierCall,
    caller: Caller,
    channel: NonNullable<MatrixRequest['channel']>,
  ) => http.send({ method, path: call.path, body: call.body, caller, channel });

  const otherStore = (business: BusinessWorld) => ({
    label: business.stores[1].label,
    token: business.stores[1].channelToken,
  });

  /** Every row a carriers route could write, of both businesses; a batch of refusals only names no parcel. */
  const written = async () => {
    const ids = [world.a.businessId, world.b.businessId];
    const read = (statement: string) => sql<unknown[]>(statement, [ids]);
    return {
      accounts: await read('SELECT * FROM carrier_account WHERE "businessId" = ANY($1::bigint[]) ORDER BY id'),
      parcels: await read('SELECT * FROM parcel WHERE "businessId" = ANY($1::bigint[]) ORDER BY id'),
      orders: await read('SELECT * FROM cod_order WHERE "businessId" = ANY($1::bigint[]) ORDER BY id'),
      batches: await read(
        'SELECT * FROM dispatch_batch WHERE "businessId" = ANY($1::bigint[]) AND cardinality("parcelIds") > 0 ORDER BY id',
      ),
    };
  };

  beforeAll(async () => {
    await server.init({ initialData: E2E_INITIAL_DATA, customerCount: 0 });
    await afterE2eInit(server);
    await server.app.get(FlagSeedService).converge();
    await server.app.get(GeoSeedService).converge();
    world = await buildWorld({
      http,
      hooks: {
        linkToBusiness: async (administratorId, businessId) => {
          await sql('UPDATE "administrator" SET "customFieldsBusinessid" = $1 WHERE "id" = $2', [
            businessId,
            administratorId.replace(/^T_/, ''),
          ]);
        },
      },
      superadmin: { username: env.SUPERADMIN_USERNAME, password: env.SUPERADMIN_PASSWORD },
      suffix: randomBytes(4).toString('hex'),
      password: PASSWORD,
    });
    for (const label of LABELS) {
      const business = world[label];
      rows[label] = await seedCarriers(server.app, ports, http, business);
      secondStoreMembers[label] = await storeLimitedMember(
        { http, sql: (statement, parameters) => sql(statement, [...(parameters ?? [])]) },
        business,
        business.stores[1],
        EVERY_GRANT,
      );
    }
    // The worker settles the seeded parcels in its own time: read the rows once nothing is on its way.
    await vi.waitFor(
      async () => {
        const unsettled = await sql<unknown[]>("SELECT 1 FROM parcel WHERE state = 'dispatching'");
        expect(unsettled).toEqual([]);
      },
      { timeout: 90_000, interval: 500 },
    );
    before = await written();
  }, 600_000);

  afterAll(async () => {
    await server.destroy();
    await removeBullKeys(e2eBullPrefix(SUITE));
  });

  /** The victim's values in an answer that the request did not send. */
  const leaks = (answer: Exchange, victim: Label): string[] => {
    const theirs = rows[victim];
    const sent = `${answer.request.path} ${JSON.stringify(answer.request.body ?? null)}`;
    const text = JSON.stringify(answer.body);
    return [theirs.accountId, theirs.accountName, theirs.orderId, theirs.dispatchedOrderId, theirs.batchId].filter(
      (value) => text.includes(value) && !sent.includes(value),
    );
  };

  const expectRefusal = (answer: Exchange, refusal: Refusal): void => {
    const body = answer.body as { code?: string; preflightFailures?: { codOrderId: string; reason: string }[] };
    expect(answer.status, JSON.stringify(answer.body)).toBe(refusal.status);
    if ('code' in refusal) {
      if (refusal.status !== 403) expect(body.code).toBe(refusal.code);
      return;
    }
    if ('leftOut' in refusal) expect(body).toEqual([]);
    else expect(body.preflightFailures?.map(({ reason }) => reason)).toEqual(['notFound']);
  };

  it('can read its own rows, so a refusal below is not an empty world', async () => {
    for (const label of LABELS) {
      const own = rows[label];
      for (const swept of CARRIER_SWEEP.filter(({ method }) => method === 'GET')) {
        await asOwner(http, world[label], 'GET', swept.call(own));
      }
      const preflight = await asOwner(http, world[label], 'POST', {
        path: DISPATCH_ROUTES.preflight,
        body: { ids: [own.orderId], agentId: own.accountId },
      });
      expect(preflight['preflightFailures']).toEqual([]);
      // The dialog's read is a POST: of one own and one foreign order it answers the own one alone.
      const shown = await asOwner(http, world[label], 'POST', {
        path: DISPATCH_ROUTES.orders,
        body: { ids: [own.orderId, rows[theOther(label)].orderId] },
      });
      expect(shown).toEqual([expect.objectContaining({ id: own.orderId })]);
    }
  });

  it.each(probes)('$name answers as for an unknown id', async ({ label, swept, probe }) => {
    const attacker = world[label];
    const theirs = rows[theOther(label)];
    const call = probe.call(rows[label], theirs);
    const unknownCall = probe.call(rows[label], UNKNOWN_ROWS);

    const answer = await send(swept.method, call, attacker.owner, ownChannel(attacker));
    const unknown = await send(swept.method, unknownCall, attacker.owner, ownChannel(attacker));

    expectRefusal(answer, probe.refusal);
    expect(shapeOf(answer, theirs)).toEqual(shapeOf(unknown, UNKNOWN_ROWS));
    expect(leaks(answer, theOther(label))).toEqual([]);
    expect(INTERNALS.filter((pattern) => pattern.test(JSON.stringify(answer.body)))).toEqual([]);
  });

  it.each(named(directions.filter(({ swept }) => swept.foreign.length === 0)))(
    "$name lists none of the other business's rows",
    async ({ label, swept }) => {
      const answer = await send(swept.method, swept.call(rows[label]), world[label].owner, ownChannel(world[label]));

      expect(answer.status).toBe(200);
      expect(leaks(answer, theOther(label))).toEqual([]);
    },
  );

  const everyRoute = named(directions);
  const refused = async (
    method: SweptCarrierRoute['method'],
    call: CarrierCall,
    caller: Caller,
    channel: NonNullable<MatrixRequest['channel']>,
  ) => {
    const answer = await send(method, call, caller, channel);
    expect(answer.status, JSON.stringify(answer.body)).toBe(403);
    return answer;
  };

  it.each(everyRoute)(
    "$name: the other business's owner with this store's token is refused",
    async ({ label, swept }) => {
      const attacker = world[theOther(label)];

      const answer = await refused(swept.method, swept.call(rows[label]), attacker.owner, victimChannel(world[label]));

      expect(leaks(answer, label)).toEqual([]);
    },
  );

  it.each(everyRoute)('$name: a member without the permission is refused', async ({ label, swept }) => {
    const business = world[label];

    await refused(swept.method, swept.call(rows[label]), business.member, ownChannel(business));
  });

  it.each(everyRoute)("$name: a member of the first store, on the second store's token, is refused", async (entry) => {
    const business = world[entry.label];

    await refused(entry.swept.method, entry.swept.call(rows[entry.label]), business.member, otherStore(business));
  });

  it.each(everyRoute)('$name: a member of the second store only, with every permission', async ({ label, swept }) => {
    const business = world[label];
    const member = secondStoreMembers[label];
    const call = swept.call(rows[label]);

    await refused(swept.method, call, member, ownChannel(business));
    const answer = await send(swept.method, call, member, otherStore(business));

    if (swept.secondStoreMember === null) expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    else expectRefusal(answer, swept.secondStoreMember);
  });

  it.each(LABELS)('business %s cannot connect a carrier whose flag is off', async (label) => {
    const { owner } = world[label];
    await expectYalidineClosed((method, call) => send(method, call, owner, ownChannel(world[label])));
  });

  it('has written nothing to either business, through any of the calls above', async () => {
    expect(await written()).toEqual(before);
  });
});
