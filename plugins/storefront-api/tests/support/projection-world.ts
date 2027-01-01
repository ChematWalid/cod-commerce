import { ProjectionService } from '../../application/projection.service';
import { asOperationContext } from '../../domain/ports/operation-context';
import type { ProjectionSource } from '../../domain/ports/projection-source.port';
import type { StoreScope } from '../../domain/store-scope';
import { FakeProjectionLocks } from '../fakes/fake-projection-locks';
import { FakeProjectionSource, FakeStorefrontStores, STORE_A, STORE_B } from '../fakes/fake-storefront';
import { InMemoryProjectionRepository } from '../fakes/in-memory-projection.repository';

export const WRITE_CTX = asOperationContext({ transaction: 'delivery' });

export const sourceOf = (
  id: string,
  overrides: Partial<ProjectionSource['product']> = {},
  soldOut = false,
): ProjectionSource => ({
  product: {
    id,
    slug: `product-${id}`,
    title: `Product ${id}`,
    status: 'active',
    price: 1000,
    oldPrice: null,
    variants: [],
    imagePath: null,
    createdAt: new Date(Number(id) * 1000),
    ...overrides,
  },
  soldOut,
});

export function projectionWorld(behaviourA: 'keep' | 'hide' = 'keep') {
  const stores = new FakeStorefrontStores().add(STORE_A, behaviourA).add(STORE_B);
  const catalog = new FakeProjectionSource(stores);
  const projection = new InMemoryProjectionRepository();
  const locks = new FakeProjectionLocks(catalog.reads);
  const service = new ProjectionService({ stores, source: catalog, projection, locks });
  return { stores, catalog, projection, locks, service };
}

export const ids = (projection: InMemoryProjectionRepository, scope: StoreScope): string[] => [
  ...projection.rowsOf(scope).keys(),
];
