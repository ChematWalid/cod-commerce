import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { type AssignResult, assignRequestSchema, DISTRIBUTION_ROUTES as R } from '@cod/shared';
import { Body, Controller, HttpCode, HttpStatus, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { ManualAssignService } from '../application/manual-assign.service';
import { DistributionRestErrorFilter } from './error-mapping';
import { DISTRIBUTION_PERMISSIONS as P } from './permissions';
import { parseBody } from './request-body';

/** Manual and bulk assign (D4416) over REST, for every client (ADR 0017). */
@Controller()
@RequireJson()
@UseFilters(DistributionRestErrorFilter)
export class AssigneeController {
  constructor(private readonly assigns: ManualAssignService<RequestContext>) {}

  /**
   * `{orderIds, assigneeId}` (null unassigns): one outcome per order, in request order; another business's or an
   * unreachable order is `not-found` for that order only. The guard asks `orders.edit` on the active store; each order
   * needs `orders.edit` and `orders.view-all` on its own store (403 when no store holds both); 422 for a body the
   * schema refuses or an assignee who is not an active member of the business.
   */
  @Post(R.assignee)
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.edit)
  assign(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<AssignResult> {
    return this.assigns.assign(ctx, parseBody(assignRequestSchema, body));
  }
}
