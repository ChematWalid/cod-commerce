import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RandomAssetNamingStrategy } from '@cod/plugin-auth';
import { CatalogImportPlugin } from '@cod/plugin-catalog-import';
import { GeoSeedService } from '@cod/plugin-geo';
import { FlagSeedService } from '@cod/plugin-platform-flags';
import { parseInternalKeys } from '@cod/shared/internal-auth';
import { AssetServerPlugin, PresetOnlyStrategy } from '@vendure/asset-server-plugin';
import { TransactionalConnection } from '@vendure/core';
import { createTestEnvironment } from '@vendure/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ASSET_ROUTE } from '../../src/config/asset-storage.config';
import { P4_ISOLATION_CASES } from '../isolation/cases';
import { IsolationHttp } from '../isolation/http';
import type { IntakeWorldPorts } from '../isolation/intake-world';
import { ORDER_OPS_WORLDS, orderOpsSnapshotOf, seedOrderOps } from '../isolation/order-ops-world';
import { type Outcome, runMatrix } from '../isolation/run';
import { storefrontBodyOf, storefrontHeadersOf, storefrontMethodOf } from '../isolation/storefront-run';
import { ORDER_OPS_TABLES, tenantRowCounts } from '../isolation/tenant-tables';
import { buildWorld, type World } from '../isolation/world';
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

const SUITE = 'p4-order-ops-isolation';
const PORT = E2E_PORTS.p4OrderOpsIsolation;
/** The demo handler registers the provider the P1 world stores a tenant secret for. */
const ENV = { PLATFORM_DEMO_HANDLERS: 'true' };
const PASSWORD = 'synthetic-isolation-password';
/** Text no answer may carry: SQL, entity names, stacks (D2136). */
const INTERNALS = [/\bselect\b.+\bfrom\b/i, /QueryFailedError/, /EntityNotFound/, /\bat .+\.(?:js|ts):\d+/];

const runsOf = P4_ISOLATION_CASES.flatMap((testCase) => [
  `${testCase.id} (A→B)`,
  ...(testCase.reverse === true ? [`${testCase.id} (B→A)`] : []),
]);

/**
 * The P4.S1 isolation rows as a test, next to P3's: the P1 world plus a pending order each business's first store
 * placed through the storefront, a cancel reason, a custom status, the order settings and a comment; then A reaches for
 * B's order, reasons, statuses and comments through every order-ops REST route and GraphQL operation, by id, by write,
 * with B's store token and as A's store-restricted member on A's other store, and B does the same to A. Every foreign id
 * answers not found, every other store is refused, nothing of the victim changes, and no answer carries the victim's ids,
 * names or text.
 */
describe('P4 isolation: a business sees and acts on only its own orders and order settings', () => {
  const env = e2eEnv({ env: ENV });
  const { server } = createTestEnvironment(buildE2eConfig({}, { suite: SUITE, port: PORT, env: ENV }));
  // CI's integration job runs no Garage, so the world's logos go to a local folder instead of S3 (as in P1's suite).
  AssetServerPlugin.init({
    route: ASSET_ROUTE,
    assetUploadDir: mkdtempSync(join(tmpdir(), 'cod-order-ops-isolation-assets-')),
    namingStrategy: new RandomAssetNamingStrategy(),
    imageTransformStrategy: new PresetOnlyStrategy({ defaultPreset: 'medium' }),
  });
  // The integration job runs no Garage: exports go to the memory storage (D2208), as in P2's suite.
  CatalogImportPlugin.init({ objectStorage: { kind: 'memory' }, linkScraper: 'fixture', appEnv: env.APP_ENV });
  const http = new IsolationHttp(`http://localhost:${String(PORT)}`);
  const sql = () => server.app.get(TransactionalConnection).rawConnection;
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
  let outcomes: Map<string, Outcome>;
  let before: Record<'a' | 'b', unknown>;

  const snapshotOf = (label: 'a' | 'b') => {
    const business = world[label];
    return orderOpsSnapshotOf(http, business, ORDER_OPS_WORLDS.get(business.label)?.orderId ?? '');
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
          await sql().query('UPDATE "administrator" SET "customFieldsBusinessid" = $1 WHERE "id" = $2', [
            businessId,
            administratorId.replace(/^T_/, ''),
          ]);
        },
      },
      superadmin: { username: env.SUPERADMIN_USERNAME, password: env.SUPERADMIN_PASSWORD },
      suffix: randomBytes(4).toString('hex'),
      password: PASSWORD,
    });
    ORDER_OPS_WORLDS.set('A', await seedOrderOps(http, ports, world.a));
    ORDER_OPS_WORLDS.set('B', await seedOrderOps(http, ports, world.b));
    before = { a: await snapshotOf('a'), b: await snapshotOf('b') };
    const ran = await runMatrix(http, world, P4_ISOLATION_CASES);
    outcomes = new Map(
      ran.map((outcome) => [
        `${outcome.case.id} (${outcome.attacker}→${outcome.attacker === 'A' ? 'B' : 'A'})`,
        outcome,
      ]),
    );
  }, 600_000);

  afterAll(async () => {
    ORDER_OPS_WORLDS.clear();
    await server.destroy();
    await removeBullKeys(e2eBullPrefix(SUITE));
  });

  it('seeds a row of each business in every order-ops tenant table', async () => {
    const counts = await tenantRowCounts(sql(), [world.a.businessId, world.b.businessId], ORDER_OPS_TABLES);

    const empty = ORDER_OPS_TABLES.filter((table) => (counts[table]?.a ?? 0) === 0 || (counts[table]?.b ?? 0) === 0);

    expect(empty).toEqual([]);
  });

  it.each(runsOf)('%s', (run) => {
    const outcome = outcomes.get(run);

    expect(
      outcome?.failures,
      `${run}: HTTP ${String(outcome?.exchange.status)} ${JSON.stringify(outcome?.exchange.body).slice(0, 400)}`,
    ).toEqual([]);
  });

  it('answers every order-ops cell without SQL, entity names or stack text', () => {
    const leaking = [...outcomes.entries()]
      .filter(([, outcome]) => INTERNALS.some((pattern) => pattern.test(JSON.stringify(outcome.exchange.body))))
      .map(([run]) => run);

    expect(leaking).toEqual([]);
  });

  it("leaves each business's order, timeline, comments, reasons, statuses and settings as its owner saw them", async () => {
    expect(await snapshotOf('a')).toEqual(before.a);
    expect(await snapshotOf('b')).toEqual(before.b);
  });

  it("changes no row of either business's seeded order: status, spam flag and schedule stay as placed", async () => {
    // Own-business create and duplicate cells add orders of their own, so only the seeded ones are read.
    const rows = await sql().query<{ status: string; isSpam: boolean; scheduledAt: Date | null }[]>(
      'SELECT status, "isSpam", "scheduledAt" FROM cod_order WHERE id = ANY($1::bigint[])',
      [[ORDER_OPS_WORLDS.get('A')?.orderId ?? '', ORDER_OPS_WORLDS.get('B')?.orderId ?? '']],
    );

    expect(rows).toHaveLength(2);
    expect(rows.every((row) => !row.isSpam && row.scheduledAt === null)).toBe(true);
    expect(new Set(rows.map((row) => row.status)).size).toBe(1);
  });
});
