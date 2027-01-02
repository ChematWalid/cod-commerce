import { RateLimit } from '@cod/plugin-rate-limit';
import { requirePermission } from '@cod/plugin-rbac/guard';
import {
  expectedRuleVersionSchema,
  ruleSwitchSchema,
  type SavedSpamRule,
  SPAM_RULE_LIMITS,
  SPAM_RULE_SCHEMA,
  SPAM_RULE_TEMPLATES,
  spamRuleOrderSchema,
  type SpamRuleBacktestView,
  type SpamRuleSchemaView,
  spamSettingsQuerySchema,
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
  Patch,
  Post,
  Put,
  Query,
  UseFilters,
} from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { SpamRuleBacktestService } from '../application/spam-rule-backtest.service';
import { SpamRulesService } from '../application/spam-rules.service';
import { SPAM_PERMISSIONS } from './permissions';
import { SpamCallers } from './spam-callers';
import { parsed, parsedDraft, SpamRestFilter, spamCall } from './spam-rest';

const SCHEMA_VIEW: SpamRuleSchemaView = {
  schema: SPAM_RULE_SCHEMA,
  limits: SPAM_RULE_LIMITS,
  templates: SPAM_RULE_TEMPLATES,
};

/**
 * A store's spam rules (D4600): `?storeId=`, else the request's active store. Reads need `orders.spam.view` on the
 * store, writes and backtests `orders.spam.manage` (D4608, D4614). Another store's or business's rule reads as unknown
 * (404).
 */
@Controller('spam/rules')
@UseFilters(SpamRestFilter)
export class SpamRulesController {
  constructor(
    private readonly callers: SpamCallers,
    @Inject(SpamRulesService) private readonly rules: SpamRulesService,
    @Inject(SpamRuleBacktestService) private readonly backtests: SpamRuleBacktestService,
  ) {}

  /** The store's rules in evaluation order. */
  @Get()
  @requirePermission(SPAM_PERMISSIONS.view)
  list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<SavedSpamRule[]> {
    return spamCall(async () => {
      const { storeId } = parsed(spamSettingsQuerySchema, query);
      return this.rules.list(await this.callers.of(ctx), storeId);
    });
  }

  /** The fields, ops, value types, limits and templates the builder renders from (D4601). */
  @Get('schema')
  @requirePermission(SPAM_PERMISSIONS.view)
  schema(): SpamRuleSchemaView {
    return SCHEMA_VIEW;
  }

  /**
   * How the draft in the body would have judged the store's recent orders (D4606); saves nothing. A draft on buyer
   * data also needs `orders.spam.view-phone`, and few matches are counted as "few" only (D4614).
   */
  @Post('backtest')
  @HttpCode(HttpStatus.OK)
  @requirePermission(SPAM_PERMISSIONS.manage)
  @RateLimit('spam-backtest-ip')
  backtest(@Ctx() ctx: RequestContext, @Query() query: unknown, @Body() body: unknown): Promise<SpamRuleBacktestView> {
    return spamCall(async () => {
      const { storeId } = parsed(spamSettingsQuerySchema, query);
      return this.backtests.check(await this.callers.of(ctx), storeId, parsedDraft(body), new Date());
    });
  }

  /** Adds a rule after the store's last one; 409 at the store's cap. */
  @Post()
  @requirePermission(SPAM_PERMISSIONS.manage)
  create(@Ctx() ctx: RequestContext, @Query() query: unknown, @Body() body: unknown): Promise<SavedSpamRule> {
    return spamCall(async () => {
      const { storeId } = parsed(spamSettingsQuerySchema, query);
      return this.rules.create(await this.callers.of(ctx), storeId, parsedDraft(body));
    });
  }

  /** Reorders the store's rules; `ids` names each of them once. Declared before `:id`, which would match `order`. */
  @Put('order')
  @requirePermission(SPAM_PERMISSIONS.manage)
  reorder(@Ctx() ctx: RequestContext, @Query() query: unknown, @Body() body: unknown): Promise<SavedSpamRule[]> {
    return spamCall(async () => {
      const { storeId } = parsed(spamSettingsQuerySchema, query);
      const { ids } = parsed(spamRuleOrderSchema, body);
      return this.rules.reorder(await this.callers.of(ctx), storeId, ids);
    });
  }

  /** Replaces a rule's draft; it keeps its place. 409 for one changed since it was read. */
  @Put(':id')
  @requirePermission(SPAM_PERMISSIONS.manage)
  update(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Query() query: unknown,
    @Body() { expectedUpdatedAt: version, ...draft }: Readonly<Record<string, unknown>>,
  ): Promise<SavedSpamRule> {
    return spamCall(async () => {
      const { storeId } = parsed(spamSettingsQuerySchema, query);
      const { expectedUpdatedAt } = parsed(expectedRuleVersionSchema, { expectedUpdatedAt: version });
      const rule = { storeId, id, expectedUpdatedAt };
      return this.rules.update(await this.callers.of(ctx), rule, parsedDraft(draft));
    });
  }

  @Patch(':id')
  @requirePermission(SPAM_PERMISSIONS.manage)
  setEnabled(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Query() query: unknown,
    @Body() body: unknown,
  ): Promise<SavedSpamRule> {
    return spamCall(async () => {
      const { storeId } = parsed(spamSettingsQuerySchema, query);
      const { enabled } = parsed(ruleSwitchSchema, body);
      return this.rules.setEnabled(await this.callers.of(ctx), { storeId, id }, enabled);
    });
  }

  /** Deletes a rule; the others keep their order. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(SPAM_PERMISSIONS.manage)
  remove(@Ctx() ctx: RequestContext, @Param('id') id: string, @Query() query: unknown): Promise<void> {
    return spamCall(async () => {
      const { storeId } = parsed(spamSettingsQuerySchema, query);
      await this.rules.remove(await this.callers.of(ctx), storeId, id);
    });
  }
}
