import {
  cursorOfParts,
  FinanceDesk,
  FinanceGate,
  FinanceRestErrorFilter,
  memberOf,
  parsed,
  partsOfCursor,
} from '@cod/plugin-finance/desk';
import { MemberThrottle, RateLimitedFilter } from '@cod/plugin-rate-limit';
import { requirePermission } from '@cod/plugin-rbac/guard';
import {
  type AdProfitsView,
  coreIdSchema,
  ProductNotFoundError,
  type ProductProfitsView,
  productProfitsQuerySchema,
  PROFIT_ROUTES as R,
  profitRangeQuerySchema,
  rankPositionSchemaOf,
  type WilayaProfitsView,
  wilayaProfitsQuerySchema,
} from '@cod/shared';
import { Controller, Get, Param, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { AdProfitsService } from '../application/ad-profits.service';
import { ProductProfitsService } from '../application/product-profits.service';
import type { ViewSight } from '../application/view-ports';
import { WilayaProfitsService } from '../application/wilaya-profits.service';
import { PROFIT_KEYS as K } from './permissions';

function productIdOf(id: string): string {
  if (!coreIdSchema.safeParse(id).success) throw new ProductNotFoundError();
  return id;
}

@Controller()
@UseFilters(FinanceRestErrorFilter, RateLimitedFilter)
export class ProductsController {
  // eslint-disable-next-line max-params -- wiring: one argument per injected service
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly throttle: MemberThrottle,
    private readonly products: ProductProfitsService,
    private readonly wilayas: WilayaProfitsService,
    private readonly ads: AdProfitsService,
  ) {}

  @Get(R.products)
  @requirePermission(K.viewProfit)
  async ofProducts(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<ProductProfitsView> {
    const sight = await this.sightOf(ctx);
    const { cursor, limit, ...asked } = parsed(productProfitsQuerySchema, query);
    if (asked.sort === 'profit' || asked.view === 'losing' || asked.spread) await this.requireBuyPrices(ctx);
    const after = cursor === undefined ? undefined : partsOfCursor(rankPositionSchemaOf(asked.sort), cursor);
    const { next, ...view } = await this.desk.read(ctx, (scope) =>
      this.products.list(scope, asked, { limit, after }, sight),
    );
    return { ...view, nextCursor: next === null ? null : cursorOfParts([asked.sort, next.rank, next.key]) };
  }

  @Get(R.wilayas)
  @requirePermission(K.viewProfit)
  async ofWilayas(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Query() query: unknown,
  ): Promise<WilayaProfitsView> {
    const sight = await this.sightOf(ctx);
    const asked = parsed(wilayaProfitsQuerySchema, query);
    if (asked.sort === 'profit') await this.requireBuyPrices(ctx);
    return this.desk.read(ctx, (scope) => this.wilayas.list(scope, productIdOf(id), asked, sight));
  }

  @Get(R.ads)
  @requirePermission(K.viewProfit)
  async ofAds(@Ctx() ctx: RequestContext, @Param('id') id: string, @Query() query: unknown): Promise<AdProfitsView> {
    const sight = await this.sightOf(ctx);
    const asked = parsed(profitRangeQuerySchema, query);
    return this.desk.read(ctx, (scope) => this.ads.list(scope, productIdOf(id), asked, sight));
  }

  private async requireBuyPrices(ctx: RequestContext): Promise<void> {
    await this.gate.require(ctx, K.viewProfit, K.viewBuyPrices);
  }

  private async sightOf(ctx: RequestContext): Promise<ViewSight> {
    const { holds } = await this.gate.requireAsking(ctx, [K.viewProfit], [K.viewBuyPrices]);
    await this.throttle.spend('finance-profit-actor', memberOf(ctx));
    return { seesBuyPrices: holds(K.viewBuyPrices) };
  }
}
