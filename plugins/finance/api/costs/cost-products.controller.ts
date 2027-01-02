import { MemberThrottle, RateLimitedFilter } from '@cod/plugin-rate-limit';
import { requireAnyPermission, RequireJson } from '@cod/plugin-rbac/guard';
import {
  coreIdSchema,
  costProductsQuerySchema,
  type CostProductsView,
  FINANCE_ROUTES as R,
  idSchema,
  TIES_TO_A_PRODUCT,
} from '@cod/shared';
import { Controller, Get, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { z } from 'zod';
import { CostProductsService, type FoundProducts } from '../../application/costs/cost-products.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { memberOf, scopeOf } from '../finance-desk';
import { FinanceGate } from '../finance-gate';
import { parsed } from '../finance-request';
import { cursorOfParts, partsOfCursor } from '../page-cursor';

const positionSchema = z.tuple([coreIdSchema, idSchema]);

const positionOf = (cursor: string) => {
  const [productId, storeId] = partsOfCursor(positionSchema, cursor);
  return { productId, storeId };
};

const nextCursorOf = ({ next }: FoundProducts): string | null =>
  next === null ? null : cursorOfParts([next.id, next.storeId]);

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter, RateLimitedFilter)
export class CostProductsController {
  constructor(
    private readonly gate: FinanceGate,
    private readonly throttle: MemberThrottle,
    private readonly products: CostProductsService,
  ) {}

  @Get(R.costProducts)
  @requireAnyPermission(...TIES_TO_A_PRODUCT)
  async search(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<CostProductsView> {
    await this.gate.requireAny(ctx, TIES_TO_A_PRODUCT);
    await this.throttle.spend('finance-product-search-actor', memberOf(ctx));
    const { q, storeId, cursor, limit } = parsed(costProductsQuerySchema, query);
    const after = cursor === undefined ? undefined : positionOf(cursor);
    const found = await this.products.page(scopeOf(ctx), { storeId, search: q, after, limit });
    return { rows: found.rows, nextCursor: nextCursorOf(found) };
  }
}
