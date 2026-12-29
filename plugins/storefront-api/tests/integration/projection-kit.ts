import { CatalogProductNews } from '@cod/plugin-catalog';
import { TenantTransaction } from '@cod/plugin-tenancy';
import { toBusinessId, toStoreId } from '@cod/shared';
import { type BusinessFixture, makePack, type StoreFixture } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { PROJECTION_CONSUMER_NAME } from '../../domain/constants';
import type { StoreScope } from '../../domain/store-scope';
import type { StorefrontSuite } from './storefront-kit';

const POLL_MS = 50;
const DEADLINE_MS = 20_000;

export async function until(holds: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + DEADLINE_MS;
  while (!(await holds())) {
    if (Date.now() > deadline) throw new Error('the condition did not hold in time');
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

export const scopeOf = (business: BusinessFixture, store: StoreFixture): StoreScope => ({
  businessId: toBusinessId(business.businessId),
  storeId: toStoreId(store.id),
});

export interface PackedShirt {
  readonly shirtId: string;
  readonly red: string;
  readonly blue: string;
  readonly packId: string;
}

export class ProjectionKit {
  constructor(private readonly suite: StorefrontSuite) {}

  async aPackedShirt(
    business: BusinessFixture,
    store: StoreFixture,
    units: readonly number[] = [],
  ): Promise<PackedShirt> {
    const { kit } = this.suite;
    const shirt = await kit.product('Packed shirt', { optionGroups: [{ name: 'Color', values: ['Red', 'Blue'] }] });
    const pack = await kit.product('Pack of one shirt');
    const [red = '', blue = ''] = await this.variantsOf(shirt.id);
    const [packVariantId = ''] = await this.variantsOf(pack.id);
    for (const [index, left] of units.entries()) await kit.countStock([red, blue][index] ?? '', left);
    const query = (sql: string, parameters: readonly unknown[]) => kit.query(sql, parameters);
    await makePack(query, { business, store, packVariantId }, [{ variantIds: [red, blue], quantity: 1 }]);
    return { shirtId: shirt.id, red, blue, packId: pack.id };
  }

  async tell(business: BusinessFixture, store: StoreFixture, productId: string): Promise<void> {
    const { app } = this.suite.kit;
    const scope = scopeOf(business, store);
    const ctx = await app.get(RequestContextService).create({ apiType: 'admin' });
    await app
      .get(TenantTransaction)
      .run(ctx, scope, (within) => app.get(CatalogProductNews).productChanged(within, scope, productId));
  }

  private async deliveriesOf(productId: string): Promise<string[]> {
    const rows = await this.suite.kit.query<{ status: string }>(
      `SELECT d.status FROM outbox_delivery d
       JOIN outbox_event e ON e.id = d."outboxId" AND e."createdAt" = d."createdAt"
     WHERE d.consumer = $2 AND e.topic = 'product.changed' AND e."aggregateId" = $1
     ORDER BY d."createdAt", d."outboxId"`,
      [productId, PROJECTION_CONSUMER_NAME],
    );
    return rows.map((row) => row.status);
  }

  async deliveriesSettled(productId: string, count: number): Promise<boolean> {
    const statuses = await this.deliveriesOf(productId);
    return statuses.length >= count && statuses.every((status) => status === 'done');
  }

  private async variantsOf(productId: string): Promise<string[]> {
    const rows = await this.suite.kit.query<{ id: string }>(
      'SELECT id::text AS id FROM product_variant WHERE "productId" = $1 AND "deletedAt" IS NULL ORDER BY id',
      [productId],
    );
    return rows.map(({ id }) => id);
  }
}
