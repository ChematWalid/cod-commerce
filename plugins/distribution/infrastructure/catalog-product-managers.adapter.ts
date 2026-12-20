import { ProductOrderManagersReader } from '@cod/plugin-catalog';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { ProductManagers } from '../domain/ports/product-managers.port';

/** {@link ProductManagers} over catalog's product settings (D4407); reads on the scope's transaction (M10). */
@Injectable()
export class CatalogProductManagers implements ProductManagers {
  constructor(private readonly reader: ProductOrderManagersReader) {}

  of(scope: TenantScope, storeId: string, productIds: readonly string[]): Promise<readonly string[]> {
    return this.reader.of(scope, storeId, productIds);
  }
}
