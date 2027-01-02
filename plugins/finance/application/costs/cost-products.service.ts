import { type CostProductView, StoreNotFoundError, type TenantScope } from '@cod/shared';
import type { ProductSearchPage } from '../../domain/ports/product-search.port';
import type { CostPorts } from './cost-ports';

export interface FoundProducts {
  readonly rows: readonly CostProductView[];
  readonly next: CostProductView | null;
}

export class CostProductsService {
  constructor(private readonly ports: Pick<CostPorts, 'stores' | 'productSearch'>) {}

  async page(scope: TenantScope, page: ProductSearchPage): Promise<FoundProducts> {
    const { stores, productSearch } = this.ports;
    const { storeId, limit } = page;
    if (storeId !== undefined && !(await stores.has(scope, storeId))) throw new StoreNotFoundError();
    const found = await productSearch.page(scope, { ...page, limit: limit + 1 });
    const rows = found.slice(0, limit);
    return { rows, next: found.length > limit ? (rows.at(-1) ?? null) : null };
  }
}
