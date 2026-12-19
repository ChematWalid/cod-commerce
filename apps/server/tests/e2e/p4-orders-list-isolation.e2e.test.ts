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
import { ORDER_OPS_WORLDS, seedOrderOps } from '../isolation/order-ops-world';
import { type Outcome, runMatrix } from '../isolation/run';
import { ownChannel } from '../isolation/matrix';
import { storefrontBodyOf, storefrontHeadersOf, storefrontMethodOf } from '../isolation/storefront-run';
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

const SUITE = 'p4-orders-list-isolation';
const PORT = E2E_PORTS.p4OrdersList;
const ENV = { PLATFORM_DEMO_HANDLERS: 'true' };
const PASSWORD = 'synthetic-isolation-password';
/** The cells of the orders list's endpoints: list, counts, bulk, export start and status, over REST and GraphQL. */
const LIST_CELL =
  /^orderOps\.(?:get-\/orders|codOrder(?:List|Counts|Export)|bulkSetCodOrderStatus|post-\/orders|startCodOrderExport)/;

const cases = P4_ISOLATION_CASES.filter((testCase) => LIST_CELL.test(testCase.id));
const runsOf = cases.flatMap((testCase) => [
  `${testCase.id} (A→B)`,
  ...(testCase.reverse === true ? [`${testCase.id} (B→A)`] : []),
]);

/**
 * P4.S2's orders list through the full server: two businesses each with a placed order and an export; the list,
 * counts, search, bulk change and export endpoints are swept with B's ids and store token (and the reverse), each
 * business's own list holds its own order only, a search for the other's buyer finds nothing, and an export's file
 * key sits under the owner's business and store.
 */
describe("P4.S2 isolation: the orders list, search, bulk and export reach only the caller's own business", () => {
  const env = e2eEnv({ env: ENV });
  const { server } = createTestEnvironment(buildE2eConfig({}, { suite: SUITE, port: PORT, env: ENV }));
  AssetServerPlugin.init({
    route: ASSET_ROUTE,
    assetUploadDir: mkdtempSync(join(tmpdir(), 'cod-orders-list-isolation-assets-')),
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

  /** The order ids an owner's list answers on its own first store. */
  const listedBy = async (label: 'a' | 'b'): Promise<string[]> => {
    const business = world[label];
    const exchange = await http.send({
      method: 'GET',
      path: '/orders',
      caller: business.owner,
      channel: ownChannel(business),
    });
    const items = (exchange.body as { items: { id: string }[] }).items;
    return items.map((item) => item.id);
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
    const ran = await runMatrix(http, world, cases);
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

  it.each(runsOf)('%s', (run) => {
    const outcome = outcomes.get(run);

    expect(
      outcome?.failures,
      `${run}: HTTP ${String(outcome?.exchange.status)} ${JSON.stringify(outcome?.exchange.body).slice(0, 400)}`,
    ).toEqual([]);
  });

  it("lists each business's own orders, the seeded one included, and none of the other's", async () => {
    // The matrix's own-business create and duplicate cells add orders, so the list is checked against the rows each owns.
    const owned = async (label: 'a' | 'b'): Promise<string[]> =>
      (
        await sql().query<{ id: string }[]>('SELECT id::text AS id FROM cod_order WHERE "businessId" = $1', [
          world[label].businessId,
        ])
      ).map((row) => row.id);

    for (const [label, key] of [
      ['a', 'A'],
      ['b', 'B'],
    ] as const) {
      const listed = await listedBy(label);
      expect(listed).toContain(ORDER_OPS_WORLDS.get(key)?.orderId);
      expect([...listed].sort()).toEqual([...(await owned(label))].sort());
    }
  });

  it("keeps each business's export jobs on its own rows: one per business, the seeded one", async () => {
    const rows = await sql().query<{ id: string; businessId: string }[]>(
      'SELECT id, "businessId" FROM order_export_job WHERE "businessId" = ANY($1::bigint[])',
      [[world.a.businessId, world.b.businessId]],
    );

    expect(rows.filter((row) => row.businessId === world.a.businessId).map((row) => row.id)).toContain(
      ORDER_OPS_WORLDS.get('A')?.exportId,
    );
    expect(rows.filter((row) => row.businessId === world.b.businessId).map((row) => row.id)).not.toContain(
      ORDER_OPS_WORLDS.get('A')?.exportId,
    );
  });
});
