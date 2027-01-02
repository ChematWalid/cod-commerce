import { requireAnyPermission, RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  FINANCE_ROUTES as R,
  type PostedView,
  refundAmountBodySchema,
  dueCorrectionBodySchema,
  refundEntryKindSchema,
  duePaymentBodySchema,
  refundsQuerySchema,
  type RefundsView,
} from '@cod/shared';
import { Body, Controller, Get, Param, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { DueListService } from '../../application/dues/due-list.service';
import { RecordDueEntryService } from '../../application/dues/record-due-entry.service';
import { refundView } from '../../application/dues/refund-view';
import { NamedMembers } from '../../application/named-members.service';
import { OverdraftCheck } from '../../application/wallets/overdraft-check.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk, scopeOf } from '../finance-desk';
import { type FinanceAccess, FinanceGate } from '../finance-gate';
import { keyedRequestOf, parsed, refundIdOf } from '../finance-request';
import { nextCursorOf, windowOf } from '../page-cursor';
import { FINANCE_KEYS_OF as K, KEY_OF_REFUND_ENTRY } from '../permissions';

const targetOf = (refundId: string): string => `refund-entry:${refundId}`;

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter)
export class RefundsController {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly refunds: DueListService,
    private readonly entries: RecordDueEntryService,
    private readonly overdrafts: OverdraftCheck,
    private readonly members: NamedMembers,
  ) {}

  @Get(R.refunds)
  @requirePermission(K.viewRefunds)
  async list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<RefundsView> {
    await this.gate.require(ctx, K.viewRefunds);
    const { state, ...page } = parsed(refundsQuerySchema, query);
    const { rows, next, total } = await this.refunds.refunds(scopeOf(ctx), state, windowOf(page));
    const members = await this.members.of(
      scopeOf(ctx),
      rows.flatMap(({ ceiling, entries }) => [ceiling?.actorId ?? null, ...entries.map(({ actorId }) => actorId)]),
    );
    return { rows: rows.map(refundView), nextCursor: nextCursorOf(next), total, members };
  }

  @Post(R.refundEntries)
  @requireAnyPermission(K.recordRefunds, K.correctRefunds)
  async record(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<PostedView> {
    await this.gate.requireAny(ctx, [K.recordRefunds, K.correctRefunds]);
    const { kind } = parsed(refundEntryKindSchema, body);
    const access = await this.gate.require(ctx, KEY_OF_REFUND_ENTRY[kind], K.viewRefunds);
    const refundId = refundIdOf(id);
    if (kind === 'payment') return this.pay(ctx, access, refundId, body);
    return kind === 'correction' ? this.correct(ctx, refundId, body) : this.change(ctx, refundId, body);
  }

  private async pay(
    ctx: RequestContext,
    { seesBalances }: FinanceAccess,
    refundId: string,
    body: unknown,
  ): Promise<PostedView> {
    const { input, request } = keyedRequestOf(duePaymentBodySchema, targetOf(refundId), body);
    const { amount, walletId, method, occurredAt, note } = input;
    const payment = { amount, walletId, method, occurredAt: new Date(occurredAt), note };
    const operation = await this.desk.run(ctx, (caller) => this.entries.pay(caller, refundId, payment, request));
    const isOverdrawn = await this.overdrafts.afterCommit(scopeOf(ctx), walletId, operation);
    return { id: operation.id, ...(seesBalances ? { isOverdrawn } : {}) };
  }

  private async correct(ctx: RequestContext, refundId: string, body: unknown): Promise<PostedView> {
    const { input, request } = keyedRequestOf(dueCorrectionBodySchema, targetOf(refundId), body);
    const { id } = await this.desk.run(ctx, (caller) => this.entries.correct(caller, refundId, input, request));
    return { id };
  }

  private async change(ctx: RequestContext, refundId: string, body: unknown): Promise<PostedView> {
    const { input, request } = keyedRequestOf(refundAmountBodySchema, targetOf(refundId), body);
    const { id } = await this.desk.run(ctx, (caller) => this.entries.change(caller, refundId, input, request));
    return { id };
  }
}
