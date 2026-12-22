import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { orderCarrierUpdateSchema } from '@cod/shared';
import { Body, Controller, HttpCode, HttpStatus, Param, Patch, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { OrderCarrierService } from '../application/order-carrier.service';
import { ORDER_CARRIER_ROUTE } from '../domain/constants';
import { CarriersRestErrorFilter } from './error-mapping';
import { CARRIERS_PERMISSIONS as P } from './permissions';
import { parseBody } from './request-body';

/** The carrier one order will be dispatched with, over REST (ADR 0017). */
@Controller()
@RequireJson()
@UseFilters(CarriersRestErrorFilter)
export class OrderCarrierController {
  constructor(private readonly orders: OrderCarrierService<RequestContext>) {}

  /**
   * `{agentId}` sets the order's carrier account, null clears it. The guard asks `orders.dispatch` on the active store;
   * the order needs it on its own store, and to be one the caller may list, else it is 404 like another business's
   * account. 409 unless the order is Confirmed, and while it is at a carrier.
   */
  @Patch(ORDER_CARRIER_ROUTE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(P.dispatch)
  setCarrier(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<void> {
    return this.orders.setCarrier(ctx, id, parseBody(orderCarrierUpdateSchema, body).agentId);
  }
}
