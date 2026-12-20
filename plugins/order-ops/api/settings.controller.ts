import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderSettings } from '@cod/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  UseFilters,
} from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import type { CancelReasonView } from '../application/cancel-reasons.service';
import type { CancelReasonRow } from '../domain/ports/cancel-reason-store.port';
import type { CustomStatusRow } from '../domain/ports/custom-status-store.port';
import { OrderOpsRestErrorFilter } from './error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';
import { SettingsActions } from './settings-actions';

/**
 * The business's order settings for clients that do not speak GraphQL (ADR 0017): cancel reasons, custom statuses
 * and the two switches. Reads need `orders.view`, writes `store.settings.edit` (D4113); another business's id is 404.
 */
@Controller()
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class SettingsController {
  constructor(private readonly actions: SettingsActions) {}

  /** Every cancel reason, archived ones too, with its order count over the caller's stores. */
  @Get('cancel-reasons')
  @requirePermission(P.view)
  listReasons(@Ctx() ctx: RequestContext): Promise<CancelReasonView[]> {
    return this.actions.listReasons(ctx);
  }

  /** Adds a reason; 409 `order-ops.name-taken` for a name the business uses. */
  @Post('cancel-reasons')
  @HttpCode(HttpStatus.CREATED)
  @requirePermission(P.settingsEdit)
  createReason(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<CancelReasonRow> {
    return this.actions.createReason(ctx, body);
  }

  /** Adds the seven suggested reasons the first time; a later call changes nothing. Answers the list. */
  @Post('cancel-reasons/suggested')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.settingsEdit)
  seedSuggestedReasons(@Ctx() ctx: RequestContext): Promise<CancelReasonView[]> {
    return this.actions.seedSuggestedReasons(ctx);
  }

  /** Edits a reason's name, colour or "ask for a note". */
  @Patch('cancel-reasons/:id')
  @requirePermission(P.settingsEdit)
  updateReason(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<CancelReasonRow> {
    return this.actions.updateReason(ctx, id, body);
  }

  /** Archives a reason: never a delete, so the orders that record it keep it. */
  @Delete('cancel-reasons/:id')
  @requirePermission(P.settingsEdit)
  archiveReason(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<CancelReasonRow> {
    return this.actions.archiveReason(ctx, id);
  }

  /** Every custom status, both kinds (`order` and `label`). */
  @Get('custom-status')
  @requirePermission(P.view)
  listStatuses(@Ctx() ctx: RequestContext): Promise<readonly CustomStatusRow[]> {
    return this.actions.listStatuses(ctx);
  }

  /** Adds a custom status; 409 `order-ops.name-taken` for a name the business uses for that kind. */
  @Post('custom-status')
  @HttpCode(HttpStatus.CREATED)
  @requirePermission(P.settingsEdit)
  createStatus(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<CustomStatusRow> {
    return this.actions.createStatus(ctx, body);
  }

  /** Edits a custom status. */
  @Patch('custom-status/:id')
  @requirePermission(P.settingsEdit)
  updateStatus(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<CustomStatusRow> {
    return this.actions.updateStatus(ctx, id, body);
  }

  /** The two switches, the defaults before the first save. */
  @Get('order-settings')
  @requirePermission(P.view)
  getSettings(@Ctx() ctx: RequestContext): Promise<OrderSettings> {
    return this.actions.getSettings(ctx);
  }

  /** Replaces the two switches. */
  @Put('order-settings')
  @requirePermission(P.settingsEdit)
  putSettings(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<OrderSettings> {
    return this.actions.putSettings(ctx, body);
  }
}
