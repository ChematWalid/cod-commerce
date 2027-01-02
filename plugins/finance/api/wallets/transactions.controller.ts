import { requireAnyPermission, RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  type LedgerPageView,
  FINANCE_ROUTES as R,
  movementBodySchema,
  type PostedView,
  transferBodySchema,
} from '@cod/shared';
import { Body, Controller, Get, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { NamedMembers } from '../../application/named-members.service';
import type { Operation } from '../../application/once';
import { LedgerListService } from '../../application/wallets/ledger-list.service';
import { MoveMoneyService } from '../../application/wallets/move-money.service';
import { OverdraftCheck } from '../../application/wallets/overdraft-check.service';
import { RecordMovementService } from '../../application/wallets/record-movement.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk, scopeOf } from '../finance-desk';
import { type FinanceAccess, FinanceGate } from '../finance-gate';
import { keyedRequestOf } from '../finance-request';
import { nextCursorOf } from '../page-cursor';
import { FINANCE_KEYS_OF as K, KEY_OF_MOVEMENT, SEES_BALANCES } from '../permissions';
import { ledgerQueryOf } from './ledger-query';

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter)
export class TransactionsController {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly movements: RecordMovementService,
    private readonly transfers: MoveMoneyService,
    private readonly overdrafts: OverdraftCheck,
    private readonly ledger: LedgerListService,
    private readonly members: NamedMembers,
  ) {}

  @Post(R.movements)
  @requireAnyPermission(K.recordEntries, K.correctWallets)
  async record(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<PostedView> {
    await this.gate.requireAny(ctx, [K.recordEntries, K.correctWallets]);
    const { input, request } = keyedRequestOf(movementBodySchema, 'movement', body);
    const access = await this.gate.require(ctx, KEY_OF_MOVEMENT[input.kind]);
    const operation = await this.desk.run(ctx, (caller) => this.movements.record(caller, input, request));
    return this.posted(ctx, access, input.walletId, operation);
  }

  @Post(R.transfers)
  @requirePermission(K.recordTransfers)
  async move(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<PostedView> {
    const access = await this.gate.require(ctx, K.recordTransfers);
    const { input, request } = keyedRequestOf(transferBodySchema, 'transfer', body);
    const operation = await this.desk.run(ctx, (caller) => this.transfers.move(caller, input, request));
    return this.posted(ctx, access, input.fromWalletId, operation);
  }

  @Get(R.transactions)
  @requirePermission(K.viewWallets)
  async list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<LedgerPageView> {
    await this.gate.require(ctx, ...SEES_BALANCES);
    const { holds } = await this.gate.requireAny(ctx, [...SEES_BALANCES, K.viewSalaries]);
    const { filter, window } = ledgerQueryOf(query);
    const scope = scopeOf(ctx);
    const { next, ...page } = await this.ledger.page(scope, filter, window, holds(K.viewSalaries));
    const members = await this.members.of(
      scope,
      page.rows.map(({ actorId }) => actorId),
    );
    return { ...page, nextCursor: nextCursorOf(next), members };
  }

  private async posted(
    ctx: RequestContext,
    { seesBalances }: FinanceAccess,
    walletId: string,
    operation: Operation,
  ): Promise<PostedView> {
    const isOverdrawn = await this.overdrafts.afterCommit(scopeOf(ctx), walletId, operation);
    return { id: operation.id, ...(seesBalances ? { isOverdrawn } : {}) };
  }
}
