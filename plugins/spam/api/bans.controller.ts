import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { orderBanBodySchema, type OrderBanView, orderUnbanBodySchema, type OrderUnbanView } from '@cod/shared';
import { Body, Controller, HttpCode, HttpStatus, Inject, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { SpamListsService } from '../application/spam-lists.service';
import { SPAM_PERMISSIONS } from './permissions';
import { SpamCallers } from './spam-callers';
import { parsed, SpamRestFilter, spamCall } from './spam-rest';

/**
 * Ban and unban a buyer (api-surface.md "Orders", D4506): a phone (any format, stored E.164) or a device key,
 * business-wide, so `orders.spam.manage` on every store of the business is required (403 otherwise). Both are
 * idempotent; each change writes its event once.
 */
@Controller('orders')
@RequireJson()
@UseFilters(SpamRestFilter)
export class BansController {
  constructor(
    private readonly callers: SpamCallers,
    @Inject(SpamListsService) private readonly lists: SpamListsService,
  ) {}

  /** Refuses the phone or device in every store; `created` false when it was banned already. */
  @Post('ban')
  @HttpCode(HttpStatus.OK)
  @requirePermission(SPAM_PERMISSIONS.manage)
  ban(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<OrderBanView> {
    return spamCall(async () => this.lists.ban(await this.callers.of(ctx), parsed(orderBanBodySchema, body)));
  }

  /** Lifts the ban in every store; `unbanned` false when there was none. */
  @Post('unban')
  @HttpCode(HttpStatus.OK)
  @requirePermission(SPAM_PERMISSIONS.manage)
  unban(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<OrderUnbanView> {
    return spamCall(async () => this.lists.unban(await this.callers.of(ctx), parsed(orderUnbanBodySchema, body)));
  }
}
