import type { CostProductView, TenantScope } from '@cod/shared';

export interface ProductSearchPage {
  readonly storeId?: string;
  readonly search?: string;
  readonly after?: { readonly productId: string; readonly storeId: string };
  readonly limit: number;
}

export interface ProductSearch {
  page(scope: TenantScope, page: ProductSearchPage): Promise<readonly CostProductView[]>;
}
