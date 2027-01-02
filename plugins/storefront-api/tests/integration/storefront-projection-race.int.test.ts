import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { TenantTransaction } from '@cod/plugin-tenancy';
import { RequestContextService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { ProjectionService } from '../../application/projection.service';
import { asOperationContext, type OperationContext } from '../../domain/ports/operation-context';
import type { StoreScope } from '../../domain/store-scope';
import { CatalogProjectionSource } from '../../infrastructure/catalog-projection-source';
import {
  PgProjectionLock,
  PROJECTION_PRODUCT_KEY_SQL,
  PROJECTION_STORE_KEY_SQL,
  ProjectionLockOutsideTransactionError,
} from '../../infrastructure/pg-projection-lock';
import { ProjectionNewsOutbox } from '../../infrastructure/projection-news.outbox';
import { TenancyStorefrontStore } from '../../infrastructure/tenancy-storefront-store.adapter';
import { TypeOrmProjectionRepository } from '../../infrastructure/typeorm-projection.repository';
import { GatedProjectionSource } from '../support/gated-projection-source';
import { ProjectionKit, scopeOf, until } from './projection-kit';
import { idsOf, storefrontSuite } from './storefront-kit';

const suite = storefrontSuite(947, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
const projection = new ProjectionKit(suite);
/** The low 32 bits: `pg_locks` splits a 64-bit advisory key into `classid` (high half) and `objid` (low half). */
const LOW_32_BITS = 4294967295;

interface StoredRow {
  readonly price: number;
  readonly soldOut: boolean;
  readonly listed: boolean;
}

const rowOf = async (productId: string): Promise<StoredRow | undefined> => {
  const rows = await suite.kit.query<StoredRow>(
    'SELECT price, "soldOut", listed FROM storefront_product WHERE "productId" = $1',
    [productId],
  );
  return rows[0];
};

/** True when some session waits, not yet granted, on the advisory lock whose 64-bit key `keySql` computes. */
const someoneWaitsOn = async (keySql: string, parameters: readonly string[]): Promise<boolean> => {
  const waiting = await suite.kit.query<{ pid: number }>(
    `SELECT l.pid FROM pg_locks l, (SELECT ${keySql} AS k) AS lock_key
     WHERE l.locktype = 'advisory' AND NOT l.granted AND l.objsubid = 1
       AND l.classid::bigint = ((lock_key.k >> 32) & ${String(LOW_32_BITS)})
       AND l.objid::bigint = (lock_key.k & ${String(LOW_32_BITS)})`,
    parameters,
  );
  return waiting.length > 0;
};

/** A projection service whose catalog reads the test can hold, on the real store, repository and locks. */
function gatedService(): { service: ProjectionService; source: GatedProjectionSource } {
  const { app } = suite.kit;
  const source = new GatedProjectionSource(app.get(CatalogProjectionSource));
  const service = new ProjectionService({
    stores: app.get(TenancyStorefrontStore),
    source,
    projection: app.get(TypeOrmProjectionRepository),
    locks: app.get(PgProjectionLock),
    news: app.get(ProjectionNewsOutbox),
  });
  return { service, source };
}

/** Runs `work` in its own committed tenant transaction, as an outbox delivery or the rebuild job does. */
async function inTransaction<T>(scope: StoreScope, work: (ctx: OperationContext) => Promise<T>): Promise<T> {
  const ctx = await suite.kit.app.get(RequestContextService).create({ apiType: 'admin' });
  return suite.kit.app.get(TenantTransaction).run(ctx, scope, (txCtx) => work(asOperationContext(txCtx)));
}

describe('the storefront projection under concurrent writers (#362)', () => {
  it('ends at the newest price when a delivery that read the older price commits last', async () => {
    // Arrange: the product is projected at 2900.
    const { kit, fixtures } = suite;
    const store = fixtures.a.stores[0];
    await kit.asOwner(fixtures.a, store);
    const product = await kit.product('Karakou race', { price: 2900 });
    await kit.storeUntil('/store/products', store.id, (answer) => idsOf(answer).includes(product.id));
    await until(() => projection.deliveriesSettled(product.id, 1));
    const scope = scopeOf(fixtures.a, store);
    const { service, source } = gatedService();

    // Act: a slow delivery reads 2900 and pauses; the merchant saves 2500, whose own delivery runs meanwhile.
    const gate = source.holdNextRead();
    const slowDelivery = inTransaction(scope, (ctx) => service.refreshProduct(ctx, scope, product.id));
    await gate.reached;
    await kit.updateProduct(product.id, { price: 2500 });
    await until(
      async () =>
        (await projection.deliveriesSettled(product.id, 2)) ||
        (await someoneWaitsOn(PROJECTION_PRODUCT_KEY_SQL, [store.id, product.id])),
    );
    gate.open();
    await slowDelivery;
    await until(() => projection.deliveriesSettled(product.id, 2));

    // Assert
    expect(await rowOf(product.id)).toMatchObject({ price: 2500, listed: true });
  });

  it('keeps the row of a product created while a store rebuild walked the catalog', async () => {
    // Arrange: a rebuild has walked the store's last page and has not dropped the unmet rows yet.
    const { kit, fixtures } = suite;
    const store = fixtures.b.stores[0];
    await kit.asOwner(fixtures.b, store);
    const walked = await kit.product('Haik walked');
    await kit.storeUntil('/store/products', store.id, (answer) => idsOf(answer).includes(walked.id));
    const scope = scopeOf(fixtures.b, store);
    const { service, source } = gatedService();
    const gate = source.holdLastWalkPage();
    const rebuild = inTransaction(scope, (ctx) => service.rebuildStore(ctx, scope));
    await gate.reached;

    // Act: a product is created now; its delivery runs (or waits) before the rebuild drops the unmet rows.
    const created = await kit.product('Haik created during the rebuild');
    await until(
      async () =>
        (await projection.deliveriesSettled(created.id, 1)) ||
        (await someoneWaitsOn(PROJECTION_STORE_KEY_SQL, [store.id])),
    );
    gate.open();
    const read = await rebuild;
    await until(() => projection.deliveriesSettled(created.id, 1));

    // Assert
    expect(typeof read).toBe('number');
    expect(await rowOf(created.id)).toMatchObject({ listed: true });
    expect(await rowOf(walked.id)).toMatchObject({ listed: true });
  });

  it('ends sold out when the last red and the last blue of a pack go in two transactions', async () => {
    // Arrange: one of each is left.
    const { kit, fixtures } = suite;
    const store = fixtures.a.stores[1];
    await kit.asOwner(fixtures.a, store);
    const { shirtId, packId, red, blue } = await projection.aPackedShirt(fixtures.a, store, [1, 1]);
    await kit.storeUntil('/store/products', store.id, (answer) => idsOf(answer).includes(packId));
    await until(() => projection.deliveriesSettled(shirtId, 1));
    const scope = scopeOf(fixtures.a, store);
    const { service, source } = gatedService();
    const deliver = () => inTransaction(scope, (ctx) => service.refreshProduct(ctx, scope, shirtId));

    // Act: red goes; its delivery reads the pack while blue is left, and pauses before it writes; then blue goes.
    await kit.countStock(red, 0);
    const productRead = source.holdNextRead();
    const deliveryOfRed = deliver();
    await productRead.reached;
    const packsRead = source.holdNextPacksRead();
    productRead.open();
    await packsRead.reached;
    await kit.countStock(blue, 0);
    const deliveryOfBlue = deliver();
    await until(() => someoneWaitsOn(PROJECTION_STORE_KEY_SQL, [store.id]));
    const whileHeld = await rowOf(packId);
    packsRead.open();
    await Promise.all([deliveryOfRed, deliveryOfBlue]);

    // Assert
    expect(whileHeld).toMatchObject({ soldOut: false });
    expect(await rowOf(packId)).toMatchObject({ soldOut: true });
    expect(await rowOf(shirtId)).toMatchObject({ soldOut: true });
  });

  it('refuses to take a projection lock outside a transaction, where it would order nothing', async () => {
    // Arrange
    const { kit, fixtures } = suite;
    const scope = scopeOf(fixtures.a, fixtures.a.stores[0]);
    const ctx = asOperationContext(await kit.app.get(RequestContextService).create({ apiType: 'admin' }));
    const locks = kit.app.get(PgProjectionLock);

    // Act / Assert
    await expect(locks.lockStore(ctx, scope, 'unbounded')).rejects.toBeInstanceOf(
      ProjectionLockOutsideTransactionError,
    );
    await expect(locks.lockProduct(ctx, scope, '1')).rejects.toBeInstanceOf(ProjectionLockOutsideTransactionError);
  });
});
