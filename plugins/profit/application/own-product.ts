import { ProductNotFoundError, type TenantScope } from '@cod/shared';
import type { ProductNames } from './view-ports';

export async function nameOfOwnProduct(names: ProductNames, scope: TenantScope, productId: string): Promise<string> {
  const name = (await names.of(scope, [productId])).get(productId);
  if (name === undefined) throw new ProductNotFoundError();
  return name;
}
