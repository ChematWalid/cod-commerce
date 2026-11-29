import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { TenantTransaction } from '@cod/plugin-tenancy';
import { toBusinessId, toStoreId } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { ProjectionService } from '../../application/projection.service';
import { PROJECTION_CONSUMER_NAME } from '../../domain/constants';
import { asOperationContext, type OperationContext } from '../../domain/ports/operation-context';
import type { StoreScope } from '../../domain/store-scope';
import { CatalogProjectionSource } from '../../infrastructure/catalog-projection-source';
import {
  PgProjectionLock,
  PROJECTION_PRODUCT_KEY_SQL,
  PROJECTION_STORE_KEY_SQL,
  ProjectionLockOutsideTransactionError,
} from '../../infrastructure/pg-projection-lock';
import { TenancyStorefrontStore } from '../../infrastructure/tenancy-storefront-store.adapter';
import { TypeOrmProjectionRepository } from '../../infrastructure/typeorm-projection.repository';
import { GatedProjectionSource } from '../support/gated-projection-source';
import { idsOf, storefrontSuite } from './storefront-kit';

const suite = storefrontSuite(947, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
const POLL_MS = 50;
const DEADLINE_MS = 20_000;
/** The low 32 bits: `pg_locks` splits a 64-bit advisory key into `classid` (high half) and `objid` (low half). */
const LOW_32_BITS = 4294967295;

/** Polls until `holds` answers true, or fails after the deadline. */
async function until(holds: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + DEADLINE_MS;
  while (!(await holds())) {
    if (Date.now() > deadline) throw new Error('the condition did not hold in time');
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

const rowOf = async (productId: string): Promise<{ price: number; listed: boolean } | undefined> => {
  const rows = await suite.kit.query<{ price: number; listed: boolean }>(
    'SELECT price, listed FROM storefront_product WHERE "productId" = $1',
    [productId],
  );
  return rows[0];
};

/** The statuses of the projection's deliveries of the `product.changed` events of a product, oldest first. */
const projectionDeliveriesOf = async (productId: string): Promise<string[]> => {
  const rows = await suite.kit.query<{ status: string }>(
    `SELECT d.status FROM outbox_delivery d
       JOIN outbox_event e ON e.id = d."outboxId" AND e."createdAt" = d."createdAt"
     WHERE d.consumer = $2 AND e.topic = 'product.changed' AND e."aggregateId" = $1
     ORDER BY d."createdAt", d."outboxId"`,
    [productId, PROJECTION_CONSUMER_NAME],
  );
  return rows.map((row) => row.status);
};

const deliveriesSettled = async (productId: string, count: number): Promise<boolean> => {
  const statuses = await projectionDeliveriesOf(productId);
  return statuses.length >= count && statuses.every((status) => status === 'done');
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
  });
  return { service, source };
}

/** Runs `work` in its own committed tenant transaction, as an outbox delivery or the rebuild job does. */
async function inTransaction<T>(scope: StoreScope, work: (ctx: OperationContext) => Promise<T>): Promise<T> {
  const ctx = await suite.kit.app.get(RequestContextService).create({ apiType: 'admin' });
  return suite.kit.app.get(TenantTransaction).run(ctx, scope, (txCtx) => work(asOperationContext(txCtx)));
}

const scopeOf = (business: BusinessFixture, store: StoreFixture): StoreScope => ({
  businessId: toBusinessId(business.businessId),
  storeId: toStoreId(store.id),
});

describe('the storefront projection under concurrent writers (#362)', () => {
  it('ends at the newest price when a delivery that read the older price commits last', async () => {
    // Arrange: the product is projected at 2900.
    const { kit, fixtures } = suite;
    const store = fixtures.a.stores[0];
    await kit.asOwner(fixtures.a, store);
    const product = await kit.product('Karakou race', { price: 2900 });
    await kit.storeUntil('/store/products', store.id, (answer) => idsOf(answer).includes(product.id));
    await until(() => deliveriesSettled(product.id, 1));
    const scope = scopeOf(fixtures.a, store);
    const { service, source } = gatedService();

    // Act: a slow delivery reads 2900 and pauses; the merchant saves 2500, whose own delivery runs meanwhile.
    const gate = source.holdNextRead();
    const slowDelivery = inTransaction(scope, (ctx) => service.refreshProduct(ctx, scope, product.id));
    await gate.reached;
    await kit.updateProduct(product.id, { price: 2500 });
    await until(
      async () =>
        (await deliveriesSettled(product.id, 2)) ||
        (await someoneWaitsOn(PROJECTION_PRODUCT_KEY_SQL, [store.id, product.id])),
    );
    gate.open();
    await slowDelivery;
    await until(() => deliveriesSettled(product.id, 2));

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
        (await deliveriesSettled(created.id, 1)) || (await someoneWaitsOn(PROJECTION_STORE_KEY_SQL, [store.id])),
    );
    gate.open();
    const read = await rebuild;
    await until(() => deliveriesSettled(created.id, 1));

    // Assert
    expect(typeof read).toBe('number');
    expect(await rowOf(created.id)).toMatchObject({ listed: true });
    expect(await rowOf(walked.id)).toMatchObject({ listed: true });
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
