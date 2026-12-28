import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderStockView } from '@cod/shared';
import { Controller, Get, Param, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { OrderOpsRestErrorFilter } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { OrderStocks } from './order-stocks';

@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class OrderStockController {
  constructor(private readonly stocks: OrderStocks) {}

  @Get(':id/stock')
  @requirePermission(P.stockWarnings)
  stock(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<OrderStockView> {
    return this.stocks.stockOf(ctx, id);
  }
}
