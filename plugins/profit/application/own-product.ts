import { ProductNotFoundError, type TenantScope } from '@cod/shared';
import type { ProductNames } from './view-ports';

export async function requireOwnProduct(names: ProductNames, scope: TenantScope, productId: string): Promise<void> {
  if (!(await names.of(scope, [productId])).has(productId)) throw new ProductNotFoundError();
}
