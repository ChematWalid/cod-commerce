import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  idSchema,
  openReturnBodySchema,
  RETURN_ERROR_CODES as C,
  RETURN_ROUTES as R,
  type ReturnableOrderView,
} from '@cod/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { OpenReturnService } from '../application/open-return.service';
import { ReturnRefusalError } from '../domain/errors';
import { ReturnsRestErrorFilter } from './error-mapping';
import { RETURNS_PERMISSIONS as P } from './permissions';

/** An id that names nothing reads as not found, like another business's. */
const idOf = (id: string): string => {
  if (!idSchema.safeParse(id).success) throw new ReturnRefusalError(C.NOT_FOUND);
  return id;
};

/**
 * "Goods are coming back" (D5323). The guard asks `orders.returns.create` on the active store; the order needs it and
 * `orders.view` on its own store, and one out of reach reads as not found.
 */
@Controller()
@RequireJson()
@UseFilters(ReturnsRestErrorFilter)
export class OrderReturnsController {
  constructor(private readonly returns: OpenReturnService<RequestContext>) {}

  /** The order's lines and how many units of each can still come back. `id` is the order's public id. */
  @Get(R.returnable)
  @requirePermission(P.create)
  returnable(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<ReturnableOrderView> {
    return this.returns.returnable(ctx, idOf(id));
  }

  /** `{items: [{itemId, quantity}]}`: opens a return of these units; the order stays as it is and nothing is refunded. */
  @Post(R.open)
  @requirePermission(P.create)
  open(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<{ id: string }> {
    const orderId = idOf(id);
    const parsed = openReturnBodySchema.safeParse(body);
    if (!parsed.success) throw new ReturnRefusalError(C.INVALID_INPUT);
    return this.returns.open(ctx, orderId, parsed.data.items);
  }

  /** Cancels a return opened by mistake; `id` is the return's. */
  @Post(R.cancel)
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.create)
  cancel(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<{ id: string }> {
    return this.returns.cancel(ctx, idOf(id));
  }
}
