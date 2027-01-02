import { requirePermission } from '@cod/plugin-rbac/guard';
import { tenantOf } from '@cod/plugin-tenancy';
import {
  assignmentRuleDraftSchema,
  assignmentRuleUpdateSchema,
  DISTRIBUTION_ROUTES as R,
  ruleReorderSchema,
  ruleSwitchSchema,
  type SavedAssignmentRule,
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
  UseFilters,
} from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { SETTINGS_WRITE_GATE, type SettingsWriteGate } from '../application/gates';
import { RulesService } from '../application/rules.service';
import { DistributionRestErrorFilter } from './error-mapping';
import { DISTRIBUTION_PERMISSIONS as P } from './permissions';
import { parseBody, scopeOf } from './request-body';

/**
 * The business's ordered exception rules (D4406, D4417). Reads need `orders.view`, writes `store.settings.edit` on
 * every live store; another business's rule id is 404.
 */
@Controller()
@UseFilters(DistributionRestErrorFilter)
export class AssignmentRulesController {
  constructor(
    private readonly rules: RulesService,
    @Inject(SETTINGS_WRITE_GATE) private readonly gate: SettingsWriteGate<RequestContext>,
  ) {}

  /** The rules, first tried first. */
  @Get(R.rules)
  @requirePermission(P.view)
  list(@Ctx() ctx: RequestContext): Promise<readonly SavedAssignmentRule[]> {
    return this.rules.list(scopeOf(ctx));
  }

  /** Adds a rule last; 409 at the cap, 422 for a store or target outside the business. */
  @Post(R.rules)
  @HttpCode(HttpStatus.CREATED)
  @requirePermission(P.settingsEdit)
  create(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<SavedAssignmentRule> {
    const draft = parseBody(assignmentRuleDraftSchema, body);
    const { storeIds } = tenantOf(ctx);
    return this.gate.write(ctx, (scope) => this.rules.create(scope, draft, storeIds));
  }

  /** Puts the rules in the order of `ids` (every rule id); declared before `:id`, so `reorder` is never an id. */
  @Put(R.rulesReorder)
  @requirePermission(P.settingsEdit)
  reorder(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<readonly SavedAssignmentRule[]> {
    const { ids } = parseBody(ruleReorderSchema, body);
    return this.gate.write(ctx, (scope) => this.rules.reorder(scope, ids));
  }

  /** Replaces a rule's draft, keeping its place; 409 for one changed since it was read. */
  @Put(R.rule)
  @requirePermission(P.settingsEdit)
  update(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<SavedAssignmentRule> {
    const update = parseBody(assignmentRuleUpdateSchema, body);
    const { storeIds } = tenantOf(ctx);
    return this.gate.write(ctx, (scope) => this.rules.update(scope, id, update, storeIds));
  }

  @Patch(R.rule)
  @requirePermission(P.settingsEdit)
  setEnabled(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<SavedAssignmentRule> {
    const { enabled } = parseBody(ruleSwitchSchema, body);
    const { storeIds } = tenantOf(ctx);
    return this.gate.write(ctx, (scope) => this.rules.setEnabled(scope, id, enabled, storeIds));
  }

  /** Deletes a rule; the rules after it move up one place. */
  @Delete(R.rule)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(P.settingsEdit)
  delete(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<void> {
    return this.gate.write(ctx, (scope) => this.rules.delete(scope, id));
  }
}
