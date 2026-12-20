import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { type SpamSettingsInput, spamSettingsInputSchema, spamSettingsQuerySchema } from '@cod/shared';
import { Body, Controller, Get, Inject, Put, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { SpamSettingsService } from '../application/spam-settings.service';
import { SPAM_PERMISSIONS } from './permissions';
import { SpamCallers } from './spam-callers';
import { parsed, SpamRestFilter, spamCall } from './spam-rest';

/** A store's spam protection settings (D4505): `?storeId=`, else the request's active store. */
@Controller('spam/settings')
@RequireJson()
@UseFilters(SpamRestFilter)
export class SpamSettingsController {
  constructor(
    private readonly callers: SpamCallers,
    @Inject(SpamSettingsService) private readonly settings: SpamSettingsService,
  ) {}

  /** The store's level and daily summary; the defaults when it saved none (`orders.spam.view` on the store). */
  @Get()
  @requirePermission(SPAM_PERMISSIONS.view)
  get(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<SpamSettingsInput> {
    return spamCall(async () => {
      const { storeId } = parsed(spamSettingsQuerySchema, query);
      return this.settings.get(await this.callers.of(ctx), storeId);
    });
  }

  /** Saves the store's level and daily summary (`orders.spam.manage` on the store). */
  @Put()
  @requirePermission(SPAM_PERMISSIONS.manage)
  save(@Ctx() ctx: RequestContext, @Query() query: unknown, @Body() body: unknown): Promise<SpamSettingsInput> {
    return spamCall(async () => {
      const { storeId } = parsed(spamSettingsQuerySchema, query);
      return this.settings.save(await this.callers.of(ctx), storeId, parsed(spamSettingsInputSchema, body));
    });
  }
}
