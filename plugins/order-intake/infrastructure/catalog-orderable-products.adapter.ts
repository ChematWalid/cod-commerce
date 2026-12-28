import { CatalogOrderability } from '@cod/plugin-catalog';
import type { LineProblem } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { IntakeScope } from '../domain/intake';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { OrderableProductsPort, OrderedUnits } from '../domain/ports/orderable-products.port';
import { toRequestContext } from './request-context';

@Injectable()
export class CatalogOrderableProducts implements OrderableProductsPort {
  constructor(private readonly catalog: CatalogOrderability) {}

  problemsOf(
    ctx: OperationContext,
    scope: IntakeScope,
    lines: readonly OrderedUnits[],
  ): Promise<readonly LineProblem[]> {
    return this.catalog.problemsOf(toRequestContext(ctx), scope, lines);
  }
}
