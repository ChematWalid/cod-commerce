import { CatalogOrderability } from '@cod/plugin-catalog';
import { Injectable } from '@nestjs/common';
import type { IntakeScope } from '../domain/intake';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { OrderableProductsPort } from '../domain/ports/orderable-products.port';
import { toRequestContext } from './request-context';

@Injectable()
export class CatalogOrderableProducts implements OrderableProductsPort {
  constructor(private readonly catalog: CatalogOrderability) {}

  notOrderable(ctx: OperationContext, scope: IntakeScope, variantIds: readonly string[]): Promise<readonly string[]> {
    return this.catalog.notOrderable(toRequestContext(ctx), scope, variantIds);
  }
}
