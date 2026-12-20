import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  discardAndBlockBodySchema,
  heldDevicesQuerySchema,
  type HeldDeviceView,
  type HeldDiscardedView,
  heldFilterSchema,
  heldListQuerySchema,
  type HeldOrderView,
  type HeldReleasedView,
  SPAM_ERROR_CODES,
  type SpamPage,
  type SpamSummaryView,
} from '@cod/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Param, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { HeldOrdersService } from '../application/held-orders.service';
import { SPAM_PERMISSIONS } from './permissions';
import { SpamCallers } from './spam-callers';
import { notFound, parsed, releasedOf, SpamRestFilter, spamCall } from './spam-rest';

/**
 * The held orders review (P4.S5, D4500, D4510) for the merchant dashboard and apps (ADR 0017): reads need
 * `orders.spam.view`, actions `orders.spam.manage`, each on the stores it touches; holds of other stores and
 * businesses read as unknown (404).
 */
@Controller('spam')
@RequireJson()
@UseFilters(SpamRestFilter)
export class HeldOrdersController {
  constructor(
    private readonly callers: SpamCallers,
    @Inject(HeldOrdersService) private readonly held: HeldOrdersService,
  ) {}

  /** A page of held submits, newest first: store, device, reason and buyer search filters (#491). */
  @Get('held')
  @requirePermission(SPAM_PERMISSIONS.view)
  list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<SpamPage<HeldOrderView>> {
    return spamCall(async () => this.held.list(await this.callers.of(ctx), parsed(heldListQuerySchema, query)));
  }

  /** A page of devices with held submits (By device), each with its count and newest hold. */
  @Get('held/devices')
  @requirePermission(SPAM_PERMISSIONS.view)
  devices(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<SpamPage<HeldDeviceView>> {
    return spamCall(async () => this.held.devices(await this.callers.of(ctx), parsed(heldDevicesQuerySchema, query)));
  }

  /** Held submits per store of the caller. */
  @Get('summary')
  @requirePermission(SPAM_PERMISSIONS.view)
  summary(@Ctx() ctx: RequestContext): Promise<SpamSummaryView> {
    return spamCall(async () => this.held.summary(await this.callers.of(ctx)));
  }

  /** "Not spam": places the hold as a pending order and answers its number (D4507). */
  @Post('held/:id/release')
  @HttpCode(HttpStatus.OK)
  @requirePermission(SPAM_PERMISSIONS.manage)
  release(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<HeldReleasedView> {
    return spamCall(async () => releasedOf(await this.held.release(await this.callers.of(ctx), id)));
  }

  /** Discards one held submit. */
  @Post('held/:id/discard')
  @HttpCode(HttpStatus.OK)
  @requirePermission(SPAM_PERMISSIONS.manage)
  discard(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<HeldDiscardedView> {
    return spamCall(async () => {
      if (!(await this.held.discard(await this.callers.of(ctx), id))) throw notFound(SPAM_ERROR_CODES.HOLD_NOT_FOUND);
      return { discarded: 1 };
    });
  }

  /** Discards every held submit the filter names ("Discard all" of the current view). */
  @Post('held/discard')
  @HttpCode(HttpStatus.OK)
  @requirePermission(SPAM_PERMISSIONS.manage)
  discardAll(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<HeldDiscardedView> {
    return spamCall(async () => this.held.discardAll(await this.callers.of(ctx), parsed(heldFilterSchema, body)));
  }

  /** Blocks a device in every store of the business and discards its held submits (manage on every store). */
  @Post('held/discard-and-block')
  @HttpCode(HttpStatus.OK)
  @requirePermission(SPAM_PERMISSIONS.manage)
  discardAndBlock(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<HeldDiscardedView> {
    return spamCall(async () =>
      this.held.discardAndBlock(await this.callers.of(ctx), parsed(discardAndBlockBodySchema, body)),
    );
  }
}
