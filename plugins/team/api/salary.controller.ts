import { requirePermission } from '@cod/plugin-rbac/guard';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { TeamRestErrorFilter } from './error-mapping';
import { MemberActions } from './member-actions';
import type { SalaryPaymentDto } from './member-dto';

export interface LastSalaryPaymentDto {
  readonly payment: SalaryPaymentDto | null;
}

/** "Pay salary" for clients that do not speak GraphQL (ADR 0017); the same action. */
@Controller('employees')
@UseFilters(TeamRestErrorFilter)
export class SalaryController {
  constructor(private readonly actions: MemberActions) {}

  @Post(':id/pay')
  @HttpCode(HttpStatus.OK)
  @requirePermission('team.salaries.pay')
  pay(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<SalaryPaymentDto> {
    return this.actions.pay(ctx, id, body);
  }

  @Get(':id/last-salary-payment')
  @requirePermission('team.salaries.pay')
  async last(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Query() query: unknown,
  ): Promise<LastSalaryPaymentDto> {
    return { payment: await this.actions.lastSalaryPayment(ctx, id, query) };
  }
}
