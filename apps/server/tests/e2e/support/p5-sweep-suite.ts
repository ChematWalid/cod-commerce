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
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ASSET_ROUTE } from '../../../src/config/asset-storage.config';
import {
  type CarrierCall,
  type CarrierRows,
  directionsOf,
  type Label,
  LABELS,
  theOther,
  type SweptCarrierRoute,
} from '../../isolation/carriers-sweep';
import { type Caller, type Exchange, IsolationHttp, type MatrixRequest } from '../../isolation/http';
import { asOwner, shapeOf } from '../../isolation/carriers-world';
import type { IntakeWorldPorts } from '../../isolation/intake-world';
import { ownChannel, victimChannel } from '../../isolation/matrix';
import { storeLimitedMember } from '../../isolation/spam-world';
import { storefrontBodyOf, storefrontHeadersOf, storefrontMethodOf } from '../../isolation/storefront-run';
import { buildWorld, type BusinessWorld, type World } from '../../isolation/world';
import { afterE2eInit, buildE2eConfig, E2E_INITIAL_DATA, e2eBullPrefix, e2eEnv, removeBullKeys } from './e2e-config';
import { expectRefusal, INTERNALS, leaksIn, type P5Sweep } from './p5-sweep-checks';
import { sendRaw } from './signed-request';

const PASSWORD = 'synthetic-isolation-password';
const ENV = { PLATFORM_DEMO_HANDLERS: 'true' };
const FORBIDDEN = 403;
/**
 * P5's isolation matrix over a sweep table, as business A against B and B against A. A foreign id answers exactly like
 * an unknown one, a list shows only the caller's rows, nothing of either business is written, a member without the
 * permission is refused, and a member of the business's other store reaches nothing of the first.
 */
export function describeP5Sweep<Rows extends CarrierRows>(title: string, config: P5Sweep<Rows>): void {
  const { suite, port, sweep, grants, assignedOnlyGrants, unknownRows, statements, seed, ownReads } = config;
  const { directions, named, probes } = directionsOf(sweep);

  describe(title, () => {
    const env = e2eEnv({ env: ENV });
    const { server } = createTestEnvironment(buildE2eConfig({}, { suite, port, env: ENV }));
    // CI's integration job runs no Garage: logos go to a local folder and exports to memory, as in P4's suite.
    AssetServerPlugin.init({
      route: ASSET_ROUTE,
      assetUploadDir: mkdtempSync(join(tmpdir(), 'cod-p5-isolation-assets-')),
      namingStrategy: new RandomAssetNamingStrategy(),
      imageTransformStrategy: new PresetOnlyStrategy({ defaultPreset: 'medium' }),
    });
    CatalogImportPlugin.init({ objectStorage: { kind: 'memory' }, linkScraper: 'fixture', appEnv: env.APP_ENV });
    const http = new IsolationHttp(`http://localhost:${String(port)}`);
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
          port,
          method: storefrontMethodOf(call),
          path: call.path,
          host: `api.${env.PLATFORM_DOMAIN}`,
          headers: storefrontHeadersOf(key, call),
          body: storefrontBodyOf(call),
        });
      },
    };
    let world: World;
    const rows = {} as Record<Label, Rows>;
    const secondStoreMembers = {} as Record<Label, Caller>;
    const assignedOnlyMembers = {} as Record<Label, Caller>;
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

    /** Every row a swept route could write, of both businesses. */
    const written = async () => {
      const ids = [world.a.businessId, world.b.businessId];
      const read: Record<string, unknown> = {};
      for (const [name, statement] of Object.entries(statements)) read[name] = await sql(statement, [ids]);
      return read;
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
        rows[label] = await seed({ app: server.app, ports, http, sql }, business);
        secondStoreMembers[label] = await storeLimitedMember(
          { http, sql: (statement, parameters) => sql(statement, [...(parameters ?? [])]) },
          business,
          business.stores[1],
          grants,
        );
        if (assignedOnlyGrants !== undefined) {
          assignedOnlyMembers[label] = await storeLimitedMember(
            { http, sql: (statement, parameters) => sql(statement, [...(parameters ?? [])]) },
            business,
            business.stores[0],
            assignedOnlyGrants,
          );
        }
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
      await removeBullKeys(e2eBullPrefix(suite));
    });

    const leaks = (answer: Exchange, victim: Label): string[] => leaksIn(answer, rows[victim]);

    it('can read its own rows, so a refusal below is not an empty world', async () => {
      for (const label of LABELS) {
        const own = rows[label];
        for (const swept of sweep.filter(({ method }) => method === 'GET')) {
          await asOwner(http, world[label], 'GET', swept.call(own));
        }
        await ownReads?.({ http, business: world[label], own, theirs: rows[theOther(label)] });
      }
    });

    it.each(probes)('$name answers as for an unknown id', async ({ label, swept, probe }) => {
      const attacker = world[label];
      const theirs = rows[theOther(label)];
      const call = probe.call(rows[label], theirs);
      const unknownCall = probe.call(rows[label], unknownRows);

      const answer = await send(swept.method, call, attacker.owner, ownChannel(attacker));
      const unknown = await send(swept.method, unknownCall, attacker.owner, ownChannel(attacker));

      expectRefusal(answer, probe.refusal);
      expect(shapeOf(answer, theirs)).toEqual(shapeOf(unknown, unknownRows));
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
      method: SweptCarrierRoute<Rows>['method'],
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

        const answer = await refused(
          swept.method,
          swept.call(rows[label]),
          attacker.owner,
          victimChannel(world[label]),
        );

        expect(leaks(answer, label)).toEqual([]);
      },
    );

    it.each(everyRoute)('$name: a member without the permission is refused', async ({ label, swept }) => {
      const business = world[label];

      const answer = await send(swept.method, swept.call(rows[label]), business.member, ownChannel(business));

      expectRefusal(answer, swept.member ?? { status: FORBIDDEN, code: 'FORBIDDEN' });
      expect(leaks(answer, label)).toEqual([]);
    });

    it.each(everyRoute)(
      "$name: a member of the first store, on the second store's token, is refused",
      async (entry) => {
        const business = world[entry.label];

        await refused(entry.swept.method, entry.swept.call(rows[entry.label]), business.member, otherStore(business));
      },
    );

    it.each(everyRoute)('$name: a member of the second store only, with every permission', async ({ label, swept }) => {
      const business = world[label];
      const member = secondStoreMembers[label];
      const call = swept.call(rows[label]);

      await refused(swept.method, call, member, ownChannel(business));
      const answer = await send(swept.method, call, member, otherStore(business));

      if (swept.secondStoreMember === null) expect(answer.status, JSON.stringify(answer.body)).toBe(200);
      else expectRefusal(answer, swept.secondStoreMember);
    });

    if (assignedOnlyGrants !== undefined) {
      it.each(everyRoute)('$name: a member who sees only the orders assigned to them', async ({ label, swept }) => {
        const business = world[label];

        const answer = await send(
          swept.method,
          swept.call(rows[label]),
          assignedOnlyMembers[label],
          ownChannel(business),
        );

        // Accounts and lists aside, every route that names a row says what it refuses with.
        expectRefusal(answer, swept.assignedOnly ?? { status: FORBIDDEN, code: 'FORBIDDEN' });
        expect(leaks(answer, label)).toEqual([]);
      });
    }

    it('has written nothing to either business, through any of the calls above', async () => {
      expect(await written()).toEqual(before);
    });
  });
}
