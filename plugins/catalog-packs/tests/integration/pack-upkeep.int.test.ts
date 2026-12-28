import { CatalogProductCommands } from '@cod/plugin-catalog';
import { OutboxService } from '@cod/plugin-platform-outbox';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RequestTenantScope, TenantTransaction } from '@cod/plugin-tenancy';
import { CATALOG_ERROR_CODES } from '@cod/shared';
import { failureOf, PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN, rawTestId, type StoreFixture } from '@cod/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { PackOptionsConvergeService } from '../../index';
import { choiceIds, PackOptionsKit, scopeOf, variantOf } from './pack-options-kit';
import { outboxSettled, packInput, packsSuite, type ProductResult } from './packs-kit';

const suite = packsSuite({ plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
const packs = new PackOptionsKit(suite);

interface MugTrayAndPack {
  readonly mug: ProductResult;
  readonly tray: ProductResult;
  readonly pack: ProductResult;
}

const setBusiness = (status: string): Promise<unknown> =>
  suite.kit.query('UPDATE business SET status = $1 WHERE id = $2', [status, suite.fixtures.b.businessId]);

async function savedPackIn(store: StoreFixture): Promise<MugTrayAndPack> {
  await suite.kit.asOwner(suite.fixtures.b, store);
  const mug = await suite.kit.createProduct({ title: 'Mug', price: 700 });
  const tray = await suite.kit.createProduct({ title: 'Tray', price: 900 });
  const pack = await suite.kit.createPackProduct();
  await packs.save(pack, packInput([mug.id, tray.id]));
  await outboxSettled(suite.kit);
  return { mug, tray, pack };
}

async function priceChangeArrives(store: StoreFixture, product: ProductResult, price: number): Promise<void> {
  await suite.kit.query('UPDATE product_variant_price SET price = $1 WHERE "variantId" = $2', [
    price,
    Number(rawTestId(variantOf(product))),
  ]);
  const scope = scopeOf(suite.fixtures.b, store);
  const productId = rawTestId(product.id);
  const platform = await packs.contextOn(PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN);
  await suite.kit.app.get(TenantTransaction).run(platform, scope, async (tx) => {
    await suite.kit.app.get(OutboxService).add(new RequestTenantScope(tx, scope.businessId), {
      topic: 'product.changed',
      aggregateId: productId,
      storeId: scope.storeId,
      payload: { productId, storeId: scope.storeId, change: 'updated' },
    });
  });
  await outboxSettled(suite.kit);
}

async function parkedRecomputes(): Promise<number> {
  const [row] = await suite.kit.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM outbox_delivery
      WHERE consumer = 'catalog-packs-recompute' AND status = 'parked' AND "businessId" = $1`,
    [suite.fixtures.b.businessId],
  );
  return row?.count ?? 0;
}

async function storedPrice(pack: ProductResult, store: StoreFixture): Promise<number | undefined> {
  const [row] = await suite.kit.query<{ price: number }>(
    `SELECT price FROM product_variant_price
      WHERE "variantId" = $1 AND "channelId" = (SELECT "channelId" FROM store WHERE id = $2)`,
    [Number(rawTestId(variantOf(pack))), store.id],
  );
  return row?.price;
}

describe('the packs of a suspended business', () => {
  afterEach(() => setBusiness('active'));

  it('are filled by the converge step, and answer at once when the business is back', async () => {
    // Arrange
    const { b } = suite.fixtures;
    const { mug, tray, pack } = await savedPackIn(b.stores[0]);
    await suite.kit.query('DELETE FROM catalog_pack_option WHERE "packProductId" = $1', [Number(rawTestId(pack.id))]);
    const platform = await packs.contextOn(PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN);
    await setBusiness('suspended');

    // Act
    await suite.kit.app.get(PackOptionsConvergeService).convergeAll(platform);
    await outboxSettled(suite.kit);
    const parked = await parkedRecomputes();
    await setBusiness('active');
    const variantId = variantOf(pack);
    const positions = (await packs.optionsOf([variantId], b)).get(rawTestId(variantId));

    // Assert
    expect(positions?.map(choiceIds)).toEqual([[rawTestId(variantOf(mug))], [rawTestId(variantOf(tray))]]);
    expect(parked).toBe(0);
  });

  it('are recomputed when a change arrives after the suspension, and nothing is parked', async () => {
    // Arrange
    const [store] = suite.fixtures.b.stores;
    const { mug, pack } = await savedPackIn(store);
    await setBusiness('suspended');

    // Act
    await priceChangeArrives(store, mug, 1100);

    // Assert
    expect(await storedPrice(pack, store)).toBe(1800);
    expect(await parkedRecomputes()).toBe(0);
  });

  it('stay closed to a member and to the jobs that act for one', async () => {
    // Arrange
    const { b } = suite.fixtures;
    const { mug, tray, pack } = await savedPackIn(b.stores[0]);
    await setBusiness('suspended');

    // Act
    const memberSave = await failureOf(packs.save(pack, packInput([mug.id, tray.id])));
    const forJobs = suite.kit.app.get(CatalogProductCommands).storeContext(scopeOf(b, b.stores[0]));

    // Assert
    await expect(forJobs).rejects.toMatchObject({ code: CATALOG_ERROR_CODES.PRODUCT_NOT_FOUND });
    expect(memberSave.codes).toContain('FORBIDDEN');
  });
});

describe('the packs of an archived store', () => {
  it('are not recomputed: the delivery is parked', async () => {
    // Arrange
    const [, store] = suite.fixtures.b.stores;
    const { mug, pack } = await savedPackIn(store);
    const price = await storedPrice(pack, store);
    const parkedBefore = await parkedRecomputes();
    await suite.kit.query(`UPDATE store SET status = 'archived' WHERE id = $1`, [store.id]);

    // Act
    await priceChangeArrives(store, mug, 1100);

    // Assert
    expect(await parkedRecomputes()).toBe(parkedBefore + 1);
    expect(await storedPrice(pack, store)).toBe(price);
  });
});
