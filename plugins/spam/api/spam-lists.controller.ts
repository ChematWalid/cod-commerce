import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  allowedPhoneBodySchema,
  type AllowedPhoneView,
  SPAM_ERROR_CODES,
  type SpamBlockView,
  type SpamPage,
  spamPageQuerySchema,
  trustedDeviceBodySchema,
  type TrustedDeviceView,
} from '@cod/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  UseFilters,
} from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { SpamListsService } from '../application/spam-lists.service';
import { SPAM_PERMISSIONS } from './permissions';
import { SpamCallers } from './spam-callers';
import { notFound, parsed, SpamRestFilter, spamCall } from './spam-rest';

/**
 * The business-wide spam lists (D4506): the block list, never-hold numbers and trusted devices. Reads need
 * `orders.spam.view`; writes `orders.spam.manage` on every store of the business, and a write naming a phone also
 * `orders.spam.view-phone` on every store (403 otherwise). A row of another
 * business reads as unknown (404).
 */
@Controller('spam')
@RequireJson()
@UseFilters(SpamRestFilter)
export class SpamListsController {
  constructor(
    private readonly callers: SpamCallers,
    @Inject(SpamListsService) private readonly lists: SpamListsService,
  ) {}

  /** A page of the block list, newest first; a phone masked without view-phone on every store. */
  @Get('blocks')
  @requirePermission(SPAM_PERMISSIONS.view)
  blocks(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<SpamPage<SpamBlockView>> {
    return spamCall(async () => this.lists.blocks(await this.callers.of(ctx), parsed(spamPageQuerySchema, query)));
  }

  /** Lifts a block in every store (writes `customer.unbanned`). */
  @Delete('blocks/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(SPAM_PERMISSIONS.manage)
  unblock(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<void> {
    return this.removed(async () => this.lists.unblock(await this.callers.of(ctx), id));
  }

  /** A page of never-hold numbers, newest first. */
  @Get('allowed-phones')
  @requirePermission(SPAM_PERMISSIONS.view)
  allowedPhones(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<SpamPage<AllowedPhoneView>> {
    return spamCall(async () =>
      this.lists.allowedPhones(await this.callers.of(ctx), parsed(spamPageQuerySchema, query)),
    );
  }

  /** Adds a never-hold number (any format, stored E.164); a number already listed answers its entry. */
  @Post('allowed-phones')
  @HttpCode(HttpStatus.OK)
  @requirePermission(SPAM_PERMISSIONS.manage)
  allowPhone(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<AllowedPhoneView> {
    return spamCall(async () => {
      const { phone } = parsed(allowedPhoneBodySchema, body);
      return this.lists.allowPhone(await this.callers.of(ctx), phone);
    });
  }

  /** Removes a never-hold number. */
  @Delete('allowed-phones/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(SPAM_PERMISSIONS.manage)
  removeAllowedPhone(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<void> {
    return this.removed(async () => this.lists.removeAllowedPhone(await this.callers.of(ctx), id));
  }

  /** A page of trusted devices, newest first. */
  @Get('trusted-devices')
  @requirePermission(SPAM_PERMISSIONS.view)
  trustedDevices(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<SpamPage<TrustedDeviceView>> {
    return spamCall(async () =>
      this.lists.trustedDevices(await this.callers.of(ctx), parsed(spamPageQuerySchema, query)),
    );
  }

  /** Trusts a device; 409 at the business's cap of trusted devices. */
  @Post('trusted-devices')
  @HttpCode(HttpStatus.OK)
  @requirePermission(SPAM_PERMISSIONS.manage)
  trust(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<TrustedDeviceView> {
    return spamCall(async () => {
      const { deviceKey } = parsed(trustedDeviceBodySchema, body);
      return this.lists.trust(await this.callers.of(ctx), deviceKey);
    });
  }

  /** Stops trusting a device. */
  @Delete('trusted-devices/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(SPAM_PERMISSIONS.manage)
  untrust(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<void> {
    return this.removed(async () => this.lists.untrust(await this.callers.of(ctx), id));
  }

  /** Runs a removal; 404 when the business holds no such row. */
  private removed(work: () => Promise<boolean>): Promise<void> {
    return spamCall(async () => {
      if (!(await work())) throw notFound(SPAM_ERROR_CODES.NOT_FOUND);
    });
  }
}
