import { CatalogOrderability } from '@cod/plugin-catalog';
import type { LineProblem } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { LineStockPort, LineUnits } from '../domain/ports/line-stock.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { StoreScope } from '../domain/store-scope';
import { toRequestContext } from './request-scope';

@Injectable()
export class CatalogLineStock implements LineStockPort {
  constructor(private readonly catalog: CatalogOrderability) {}

  problemsOf(ctx: OperationContext, scope: StoreScope, lines: readonly LineUnits[]): Promise<readonly LineProblem[]> {
    return this.catalog.problemsOf(toRequestContext(ctx), scope, lines);
  }
}
