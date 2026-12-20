import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  type AssignmentSettings,
  type AssignmentSummary,
  assignmentSettingsUpdateSchema,
  DISTRIBUTION_ROUTES as R,
} from '@cod/shared';
import { Body, Controller, Get, Inject, Put, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { SETTINGS_WRITE_GATE, type SettingsWriteGate } from '../application/gates';
import { SUMMARY_REACH, type SummaryReach } from '../application/order-reach';
import { SettingsService } from '../application/settings.service';
import { SummaryService } from '../application/summary.service';
import { DistributionRestErrorFilter } from './error-mapping';
import { DISTRIBUTION_PERMISSIONS as P } from './permissions';
import { parseBody, scopeOf } from './request-body';

/** The business's assignment settings and the distribution summary (D4417), REST for every client (ADR 0017). */
@Controller()
@RequireJson()
@UseFilters(DistributionRestErrorFilter)
export class AssignmentSettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly summaries: SummaryService,
    @Inject(SETTINGS_WRITE_GATE) private readonly gate: SettingsWriteGate<RequestContext>,
    @Inject(SUMMARY_REACH) private readonly reach: SummaryReach<RequestContext>,
  ) {}

  /** The settings, the defaults before the first save. */
  @Get(R.settings)
  @requirePermission(P.view)
  get(@Ctx() ctx: RequestContext): Promise<AssignmentSettings> {
    return this.settings.get(scopeOf(ctx));
  }

  /** Replaces the settings; 422 for a body the schema refuses or a reclaim time beyond a week's working minutes. */
  @Put(R.settings)
  @requirePermission(P.settingsEdit)
  put(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<AssignmentSettings> {
    const input = parseBody(assignmentSettingsUpdateSchema, body);
    return this.gate.write(ctx, (scope) => this.settings.put(scope, input));
  }

  /**
   * The mode, the unassigned and flagged open orders, and the members' loads and states, within the stores where the
   * caller holds `orders.view-all` (D4424); 403 without it on the active store.
   */
  @Get(R.summary)
  @requirePermission(P.membersView)
  async summary(@Ctx() ctx: RequestContext): Promise<AssignmentSummary> {
    return this.summaries.summary(scopeOf(ctx), await this.reach.storeIdsOf(ctx));
  }
}
