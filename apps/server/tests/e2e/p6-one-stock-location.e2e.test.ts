import { randomBytes } from 'node:crypto';
import { GeoSeedService } from '@cod/plugin-geo';
import { parseInternalKeys } from '@cod/shared/internal-auth';
import { RequestContextService, StockLocationService, TransactionalConnection } from '@vendure/core';
import { createTestEnvironment } from '@vendure/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OneStockLocation1799000000000 } from '../../src/migrations/1799000000000-one-stock-location';
import { errorCodesOf, UPDATE_GLOBAL_LANGUAGES } from '../isolation/intake-admin-queries';
import { type IntakeBusiness, type IntakeWorldPorts, provisionIntakeBusiness, sqlOf } from '../isolation/intake-world';
import { LOCATION_CHANGES, STOCK_LOCATIONS, STOCK_OF_VARIANT } from '../isolation/stock-admin-queries';
import {
  aCountedVariant,
  dispatchOrder,
  levelsOf,
  moveOrder,
  movementsOf,
  placeOrder,
  recordStockLocationReads,
  type StockLevelRow,
  undispatchOrder,
} from '../isolation/stock-world';
import { storefrontBodyOf, storefrontHeadersOf, storefrontMethodOf } from '../isolation/storefront-run';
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

const SUITE = 'p6-one-stock-location';
const PORT = E2E_PORTS.p6OneStockLocation;
const PASSWORD = 'synthetic-p6-one-stock-location-password';
const BOOT_TIMEOUT_MS = 300_000;
const SHELF = 10;
const QUANTITY = 2;
const UNIQUE_VIOLATION = '23505';

describe('one stock location for the platform (D6103)', () => {
  const env = e2eEnv();
  const { server, adminClient } = createTestEnvironment(buildE2eConfig({}, { suite: SUITE, port: PORT }));
  const key = parseInternalKeys(env.INTERNAL_HMAC_KEYS).find(({ kid }) => kid === env.INTERNAL_HMAC_ACTIVE_KID);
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
  let a: IntakeBusiness;
  let b: IntakeBusiness;
  let countedOfA: string;
  let countedOfB: string;

  const sql = <T>(statement: string, parameters: readonly unknown[] = []): Promise<T[]> =>
    sqlOf(server.app)<T>(statement, parameters);
  const aBusiness = (label: 'A' | 'B'): Promise<IntakeBusiness> =>
    provisionIntakeBusiness(server.app, {
      label,
      suffix: randomBytes(3).toString('hex'),
      password: PASSWORD,
      price: 3_500,
    });

  beforeAll(async () => {
    await server.init({ initialData: E2E_INITIAL_DATA, customerCount: 0 });
    await afterE2eInit(server);
    await server.app.get(GeoSeedService).converge();
    await adminClient.asSuperAdmin();
    await adminClient.query(UPDATE_GLOBAL_LANGUAGES);
    a = await aBusiness('A');
    b = await aBusiness('B');
    countedOfA = await aCountedVariant(server.app, a, SHELF);
    countedOfB = await aCountedVariant(server.app, b, SHELF);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
    await removeBullKeys(e2eBullPrefix(SUITE));
  });

  const orderedVariants = [
    { name: "A's counted", phone: '0555000601', isCounted: true, of: () => ({ business: a, variantId: countedOfA }) },
    { name: "B's counted", phone: '0555000602', isCounted: true, of: () => ({ business: b, variantId: countedOfB }) },
    {
      name: "A's uncounted",
      phone: '0555000603',
      isCounted: false,
      of: () => ({ business: a, variantId: a.variantId }),
    },
    {
      name: "B's uncounted",
      phone: '0555000604',
      isCounted: false,
      of: () => ({ business: b, variantId: b.variantId }),
    },
  ];

  it.each(orderedVariants)(
    'an order of $name variant moves only its own level when placed, dispatched, taken back and cancelled',
    async ({ phone, isCounted, of }) => {
      const { business, variantId } = of();
      const before = await levelsOf(server.app);
      const expectOnlyOwnLevelMoved = async (change: { onHand: number; allocated: number }): Promise<void> => {
        const moved = (level: StockLevelRow): StockLevelRow => ({
          ...level,
          onHand: level.onHand + change.onHand,
          allocated: level.allocated + change.allocated,
        });
        const expected = before.map((level) => (isCounted && level.variantId === variantId ? moved(level) : level));
        expect(await levelsOf(server.app)).toEqual(expected);
      };

      const order = await placeOrder(ports, business, { variantId, phone, quantity: QUANTITY });
      await expectOnlyOwnLevelMoved({ onHand: 0, allocated: QUANTITY });

      await moveOrder(server.app, order, 'Confirmed');
      const parcel = await dispatchOrder(server.app, order);
      await expectOnlyOwnLevelMoved({ onHand: -QUANTITY, allocated: 0 });

      expect(await undispatchOrder(server.app, business, parcel)).toBe('moved');
      await expectOnlyOwnLevelMoved({ onHand: 0, allocated: QUANTITY });

      await moveOrder(server.app, order, 'Cancelled');
      await expectOnlyOwnLevelMoved({ onHand: 0, allocated: 0 });
      expect(await movementsOf(server.app, order)).toEqual([
        'ALLOCATION',
        'SALE',
        'CANCELLATION',
        'ALLOCATION',
        'RELEASE',
      ]);
    },
  );

  it('an order reads one stock location however many stores exist', async () => {
    await aBusiness('A');
    await aBusiness('B');
    const reads = recordStockLocationReads(server.app);

    const order = await placeOrder(ports, a, { variantId: countedOfA, phone: '0555000605', quantity: QUANTITY });
    await moveOrder(server.app, order, 'Confirmed');
    const parcel = await dispatchOrder(server.app, order);
    await undispatchOrder(server.app, a, parcel);
    await moveOrder(server.app, order, 'Cancelled');
    reads.stop();

    expect(reads.rowsPerRead.length).toBeGreaterThan(0);
    expect(Math.max(...reads.rowsPerRead)).toBe(1);
  });

  it('refuses a second stock location in the database', async () => {
    const ctx = await server.app.get(RequestContextService).create({ apiType: 'admin' });

    const creating = server.app.get(StockLocationService).create(ctx, { name: 'Second' });

    await expect(creating).rejects.toMatchObject({ driverError: { code: UNIQUE_VIOLATION } });
  });

  describe("a business owner, who holds every key a role can give, on Vendure's own Admin API", () => {
    const refused = ['FORBIDDEN'];

    beforeAll(async () => {
      await adminClient.asUserWithCredentials(a.ownerEmail, PASSWORD);
    });

    it.each([
      ['its own', () => a.channelToken],
      ["the other business's", () => b.channelToken],
    ])("reads no stock of another business's variant through %s store", async (_whose, tokenOf) => {
      adminClient.setChannelToken(tokenOf());

      expect(await errorCodesOf(adminClient.query(STOCK_OF_VARIANT, { id: countedOfB }))).toEqual(refused);
    });

    it('reads no list of stock locations', async () => {
      adminClient.setChannelToken(a.channelToken);

      expect(await errorCodesOf(adminClient.query(STOCK_LOCATIONS))).toEqual(refused);
    });

    it.each(LOCATION_CHANGES)('cannot $name the shared location', async ({ document, variablesOf }) => {
      adminClient.setChannelToken(a.channelToken);
      const [location] = await sql<{ id: string; name: string }>('SELECT id::text AS id, name FROM stock_location');
      const [channel] = await sql<{ id: string }>('SELECT "channelId"::text AS id FROM store WHERE id = $1', [
        a.storeId,
      ]);
      const target = { locationId: location?.id ?? '', channelId: channel?.id ?? '' };

      expect(await errorCodesOf(adminClient.query(document, variablesOf(target)))).toEqual(refused);

      expect(await sql('SELECT id::text AS id, name FROM stock_location')).toEqual([location]);
    });
  });

  describe('the migration', () => {
    const migration = new OneStockLocation1799000000000();
    const run = async (step: 'up' | 'down'): Promise<void> => {
      const runner = server.app.get(TransactionalConnection).rawConnection.createQueryRunner();
      try {
        await runner.startTransaction();
        await migration[step](runner);
        await runner.commitTransaction();
      } catch (error: unknown) {
        await runner.rollbackTransaction();
        throw error;
      } finally {
        await runner.release();
      }
    };
    const storesOnTheLocation = async (): Promise<number> =>
      (
        await sql(
          `SELECT 1 FROM stock_location_channels_channel l JOIN store s ON s."channelId" = l."channelId"
           WHERE s.id = ANY($1::bigint[])`,
          [[a.storeId, b.storeId]],
        )
      ).length;

    it('puts older stores on the location and gives their variants a level, leaving counted ones alone', async () => {
      const before = await levelsOf(server.app);
      await run('down');
      await sql('DELETE FROM stock_level WHERE "productVariantId" = ANY($1::int[])', [[a.variantId, b.variantId]]);
      await sql(
        `DELETE FROM stock_location_channels_channel WHERE "channelId" IN
           (SELECT "channelId" FROM store WHERE id = ANY($1::bigint[]))`,
        [[a.storeId, b.storeId]],
      );
      expect(await storesOnTheLocation()).toBe(0);

      await run('up');

      expect(await storesOnTheLocation()).toBe(2);
      expect(await levelsOf(server.app)).toEqual(before);

      await run('down');
      await run('up');
      expect(await storesOnTheLocation()).toBe(2);
      expect(await levelsOf(server.app)).toEqual(before);
    });

    it('stops and deletes nothing when there are already two locations', async () => {
      const before = await levelsOf(server.app);
      await run('down');
      await sql(`INSERT INTO stock_location (name, description) VALUES ('Second', '')`);

      await expect(run('up')).rejects.toMatchObject({ driverError: { code: UNIQUE_VIOLATION } });

      expect(await sql('SELECT 1 FROM stock_location')).toHaveLength(2);
      expect(await levelsOf(server.app)).toEqual(before);

      await sql(`DELETE FROM stock_location WHERE name = 'Second'`);
      await run('up');
    });
  });
});
