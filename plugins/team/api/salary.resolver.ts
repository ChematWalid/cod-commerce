import { requirePermission } from '@cod/plugin-rbac/guard';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import { withTeamErrors } from './error-mapping';
import { MemberActions } from './member-actions';
import type { SalaryPaymentDto } from './member-dto';

interface PaySalaryArgs {
  readonly idempotencyKey: string;
  readonly month?: string | null;
  readonly afterPaymentId?: string | null;
}

/** "Pay salary" on the Admin API; the same action as the REST route. */
@Resolver()
export class SalaryResolver {
  constructor(private readonly actions: MemberActions) {}

  @Mutation()
  @requirePermission('team.salaries.pay')
  payTeamMember(
    @Ctx() ctx: RequestContext,
    @Args('id') id: string,
    @Args() { idempotencyKey, month, afterPaymentId }: PaySalaryArgs,
  ): Promise<SalaryPaymentDto> {
    return withTeamErrors(() => this.actions.pay(ctx, id, { idempotencyKey, month, afterPaymentId }));
  }

  @Query()
  @requirePermission('team.salaries.pay')
  teamMemberLastSalaryPayment(
    @Ctx() ctx: RequestContext,
    @Args('id') id: string,
    @Args('month') month: string,
  ): Promise<SalaryPaymentDto | null> {
    return withTeamErrors(() => this.actions.lastSalaryPayment(ctx, id, { month }));
  }
}
