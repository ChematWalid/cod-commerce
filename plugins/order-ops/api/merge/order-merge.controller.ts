import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import type { MergeDuplicatesResult } from '@cod/shared';
import { Controller, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { OrderOpsRestErrorFilter } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { OrderMerges } from './order-merges';

/**
 * Merging a duplicate over REST (P4.S5b, D4812): `:id` is the public `cod_order` id of a duplicate-flagged order. It
 * merges with its oldest pending twin the caller reaches; the older order is kept.
 */
@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class OrderMergeController {
  constructor(private readonly merges: OrderMerges) {}

  /**
   * Answers `MergeDuplicatesResult`. 404 outside the caller's `orders.items.edit` and `orders.cancel` stores, 403 without
   * `orders.cancel` anywhere, 409 `order-merge-no-twin`, `order-merge-not-pending`, `order-total-changed` or
   * `move-conflict` (retry), 422 when stock or a product refuses the kept order's edit; nothing is written then.
   */
  @Post(':id/merge')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.itemsEdit)
  merge(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<MergeDuplicatesResult> {
    return this.merges.merge(ctx, id);
  }
}
