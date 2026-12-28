import { type StoreId, toBusinessId } from '@cod/shared';
import {
  ChannelService,
  LanguageCode,
  ProductService,
  ProductVariantService,
  type RequestContext,
  RequestContextService,
  StockLocationService,
  TransactionalConnection,
} from '@vendure/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ProvisionedBusiness } from '../../application/provision-business.service';
import { StockLocationConvergeService } from '../../application/stock-location-converge.service';
import { StoreNotFoundError, StoreStockLocationMissingError } from '../../domain/errors';
import { asOperationContext } from '../../domain/ports/operation-context';
import { StoreStockLocations } from '../../domain/ports/store-stock-locations.port';
import { RequestTenantScope } from '../../infrastructure/request-tenant-scope';
import { useStoreApi } from './store-api-harness';

type VariantInput = Parameters<ProductVariantService['create']>[1][number];
// eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment -- GlobalFlag lives in @vendure/common, not a dependency here
const UNCOUNTED = 'FALSE' as VariantInput['trackInventory'];
const LOCK_WAIT = { timeout: 15_000, interval: 50 };

describe("a store's stock location (D6103, D6135)", () => {
  const api = useStoreApi(1021);
  let defaultChannelId: number;

  const sql = <T>(statement: string, parameters: readonly unknown[] = []): Promise<T[]> =>
    api.server.app.get(TransactionalConnection).rawConnection.query<T[]>(statement, [...parameters]);
  const contextOn = async (channelId?: number): Promise<RequestContext> => {
    const contexts = api.server.app.get(RequestContextService);
    const onDefault = await contexts.create({ apiType: 'admin' });
    if (channelId === undefined) return onDefault;
    const channelOrToken = await api.server.app.get(ChannelService).findOne(onDefault, channelId);
    return contexts.create({ apiType: 'admin', channelOrToken });
  };
  const converge = async () =>
    api.server.app.get(StockLocationConvergeService).convergeAll(asOperationContext(await contextOn()));
  const locationOf = async ({ business }: ProvisionedBusiness, storeId: StoreId): Promise<number> =>
    api.server.app
      .get(StoreStockLocations)
      .locationOf(new RequestTenantScope(await contextOn(), toBusinessId(business.id)), storeId);
  const channelsOf = async (locationId: number | null): Promise<number[]> =>
    (
      await sql<{ id: number }>(
        'SELECT "channelId" AS id FROM stock_location_channels_channel WHERE "stockLocationId" = $1 ORDER BY 1',
        [locationId],
      )
    ).map(({ id }) => id);
  const locationsOn = async (channelId: number): Promise<number[]> =>
    (
      await sql<{ id: number }>(
        'SELECT "stockLocationId" AS id FROM stock_location_channels_channel WHERE "channelId" = $1 ORDER BY 1',
        [channelId],
      )
    ).map(({ id }) => id);
  const levelsOf = (variantId: number): Promise<{ location: number; onHand: number; allocated: number }[]> =>
    sql(
      `SELECT "stockLocationId" AS location, "stockOnHand" AS "onHand", "stockAllocated" AS allocated
       FROM stock_level WHERE "productVariantId" = $1 ORDER BY 1`,
      [variantId],
    );
  const rowOf = (id: string) => api.rows().findOneByOrFail({ id });

  async function aVariant(channelId: number, slug: string): Promise<number> {
    const ctx = await contextOn(channelId);
    const translation = { languageCode: LanguageCode.en, name: slug, slug, description: '' };
    const product = await api.server.app.get(ProductService).create(ctx, { translations: [translation] });
    const [variant] = await api.server.app
      .get(ProductVariantService)
      .create(ctx, [{ productId: product.id, sku: slug, translations: [translation], trackInventory: UNCOUNTED }]);
    if (variant === undefined) throw new Error(`${slug} has no variant`);
    return variant.id as number;
  }

  async function revertToBeforeLocations(storeId: string): Promise<void> {
    const { stockLocationId } = await rowOf(storeId);
    await api.rows().update({ id: storeId }, { stockLocationId: null });
    await sql('DELETE FROM stock_location WHERE id = $1', [stockLocationId]);
  }

  beforeAll(async () => {
    defaultChannelId = (await contextOn()).channelId as number;
  });

  it("gives each new store one location, on its own channel and Vendure's default one only", async () => {
    const [alpha, bravo] = [await rowOf(api.alpha.store.id), await rowOf(api.bravo.store.id)];

    expect(alpha.stockLocationId).not.toBeNull();
    expect(alpha.stockLocationId).not.toBe(bravo.stockLocationId);
    for (const row of [alpha, bravo]) {
      expect(await locationsOn(row.channelId)).toEqual([row.stockLocationId]);
      expect(await channelsOf(row.stockLocationId)).toEqual([defaultChannelId, row.channelId]);
    }
  });

  it("puts a second store's location on its own channel, not on the one its owner was working in", async () => {
    await api.asAlpha();

    const { id } = await api.createStore('alpha-second');

    const [first, second] = [await rowOf(api.alpha.store.id), await rowOf(id)];
    expect(await locationsOn(second.channelId)).toEqual([second.stockLocationId]);
    expect(await locationsOn(first.channelId)).toEqual([first.stockLocationId]);
  });

  it('gives a new variant its row at its own store only, and never calls an uncounted one short', async () => {
    const variantId = await aVariant(api.alpha.store.channelId, 'uncounted');

    const { stockLocationId } = await rowOf(api.alpha.store.id);
    expect(await levelsOf(variantId)).toEqual([{ location: stockLocationId, onHand: 0, allocated: 0 }]);
    const ctx = await contextOn(api.alpha.store.channelId);
    const variants = api.server.app.get(ProductVariantService);
    const variant = await variants.findOne(ctx, variantId);
    if (variant === undefined) throw new Error('the variant is gone');
    expect(await variants.getSaleableStockLevel(ctx, variant)).toBe(Number.MAX_SAFE_INTEGER);
    expect(await variants.getFulfillableStockLevel(ctx, variant)).toBe(Number.MAX_SAFE_INTEGER);
    expect(await variants.getDisplayStockLevel(ctx, variant)).toBe('IN_STOCK');
  });

  it('knows the location by its id: renamed, or beside another of the same name, it is still the one', async () => {
    const { stockLocationId } = await rowOf(api.alpha.store.id);
    const bravoRow = await rowOf(api.bravo.store.id);
    const locations = api.server.app.get(StockLocationService);
    const onAlpha = await contextOn(api.alpha.store.channelId);

    await locations.update(onAlpha, { id: stockLocationId ?? 0, name: 'bravo store' });
    const report = await converge();

    expect(report).toMatchObject({ located: 0, levels: 0 });
    expect(await locationOf(api.alpha, api.alpha.store.id)).toBe(stockLocationId);
    expect(await locationOf(api.bravo, api.bravo.store.id)).toBe(bravoRow.stockLocationId);
  });

  it("never answers another business's location", async () => {
    const foreign = locationOf(api.alpha, api.bravo.store.id);

    await expect(foreign).rejects.toBeInstanceOf(StoreNotFoundError);
  });

  it('refuses in the database one location for two stores, and the deletion of a store location', async () => {
    const { stockLocationId } = await rowOf(api.alpha.store.id);

    const shared = await sqlStateRefusing(api.rows().update({ id: api.bravo.store.id }, { stockLocationId }));
    const deleted = await sqlStateRefusing(sql('DELETE FROM stock_location WHERE id = $1', [stockLocationId]));

    expect(shared).toBe('23505');
    expect(deleted).toBe('23503');
  });

  it('converges a store made before locations, with a row per variant of its own channel, and only once', async () => {
    const { id, channelId } = api.bravo.store;
    const [own, foreign] = [await aVariant(channelId, 'older'), await aVariant(api.alpha.store.channelId, 'foreign')];
    const foreignBefore = await levelsOf(foreign);
    await revertToBeforeLocations(id);
    const missing = locationOf(api.bravo, id);
    await expect(missing).rejects.toBeInstanceOf(StoreStockLocationMissingError);

    const first = await converge();
    const second = await converge();

    const { stockLocationId } = await rowOf(id);
    expect(first).toMatchObject({ located: 1, levels: 1 });
    expect(second).toEqual({ ...first, located: 0, levels: 0 });
    expect(await locationsOn(channelId)).toEqual([stockLocationId]);
    expect(await levelsOf(own)).toEqual([{ location: stockLocationId, onHand: 0, allocated: 0 }]);
    expect(await levelsOf(foreign)).toEqual(foreignBefore);
  });

  it('makes one location when two runs converge at once', async () => {
    const { id, channelId } = api.bravo.store;
    await revertToBeforeLocations(id);
    const release = await holdChannel(channelId);

    const runs = [converge(), converge()];
    try {
      await vi.waitFor(async () => {
        expect(await waitingForLocks()).toBe(2);
      }, LOCK_WAIT);
    } finally {
      await release();
    }
    const reports = await Promise.all(runs);

    expect(reports.map(({ located }) => located).sort()).toEqual([0, 1]);
    expect(await locationsOn(channelId)).toEqual([(await rowOf(id)).stockLocationId]);
  });

  it('gives its row to a variant that was still being created when the location was made', async () => {
    const { id, channelId } = api.bravo.store;
    await revertToBeforeLocations(id);
    const variantId = await aVariant(channelId, 'in-flight');
    await sql('DELETE FROM product_variant_channels_channel WHERE "productVariantId" = $1 AND "channelId" = $2', [
      variantId,
      channelId,
    ]);
    const runner = api.server.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await runner.startTransaction();
    await runner.query(
      'INSERT INTO product_variant_channels_channel ("productVariantId", "channelId") VALUES ($1, $2)',
      [variantId, channelId],
    );

    const running = converge();
    try {
      await vi.waitFor(async () => {
        expect(await waitingForLocks()).toBe(1);
      }, LOCK_WAIT);
    } finally {
      await runner.commitTransaction();
      await runner.release();
    }
    await running;

    const { stockLocationId } = await rowOf(id);
    expect(await levelsOf(variantId)).toEqual([{ location: stockLocationId, onHand: 0, allocated: 0 }]);
  });

  const waitingForLocks = async (): Promise<number> =>
    (await sql(`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`))
      .length;

  async function holdChannel(channelId: number): Promise<() => Promise<void>> {
    const runner = api.server.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await runner.startTransaction();
    await runner.query('SELECT id FROM channel WHERE id = $1 FOR UPDATE', [channelId]);
    return async () => {
      await runner.commitTransaction();
      await runner.release();
    };
  }
});

async function sqlStateRefusing(statement: Promise<unknown>): Promise<string | undefined> {
  const error = await statement.then(
    () => undefined,
    (reason: unknown) => reason as { driverError?: { code?: string } },
  );
  return error?.driverError?.code;
}
