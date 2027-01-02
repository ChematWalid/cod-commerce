import { requireAnyPermission, RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  compensationAmountBodySchema,
  compensationEntryKindSchema,
  compensationGivenBackBodySchema,
  compensationKeptBodySchema,
  compensationsQuerySchema,
  type CompensationsView,
  dueCorrectionBodySchema,
  duePaymentBodySchema,
  FINANCE_ROUTES as R,
  type PostedView,
} from '@cod/shared';
import { Body, Controller, Get, Param, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, ForbiddenError, type RequestContext } from '@vendure/core';
import { CompensationListService } from '../../application/dues/compensation-list.service';
import { compensationView } from '../../application/dues/compensation-view';
import { RecordCompensationEntryService } from '../../application/dues/record-compensation-entry.service';
import { NamedMembers } from '../../application/named-members.service';
import type { Operation } from '../../application/once';
import { OverdraftCheck } from '../../application/wallets/overdraft-check.service';
import type { AmountChange } from '../../domain/dues/compensation';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk, scopeOf } from '../finance-desk';
import { type FinanceAccess, FinanceGate } from '../finance-gate';
import { compensationIdOf, keyedRequestOf, parsed } from '../finance-request';
import { nextCursorOf, windowOf } from '../page-cursor';
import { FINANCE_KEYS_OF as K, KEY_OF_AMOUNT_CHANGE, KEYS_OF_COMPENSATION_ENTRY } from '../permissions';

const targetOf = (id: string): string => `compensation-entry:${id}`;

interface Asked {
  readonly ctx: RequestContext;
  readonly access: FinanceAccess;
  readonly id: string;
  readonly body: unknown;
}

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter)
export class CompensationsController {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly compensations: CompensationListService,
    private readonly entries: RecordCompensationEntryService,
    private readonly overdrafts: OverdraftCheck,
    private readonly members: NamedMembers,
  ) {}

  @Get(R.compensations)
  @requirePermission(K.viewCarrierCash)
  async list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<CompensationsView> {
    const { holds } = await this.gate.require(ctx, K.viewCarrierCash);
    const { state, parcelId, ...page } = parsed(compensationsQuerySchema, query);
    const asked = parcelId === undefined ? { state } : { parcelId };
    const { rows, next, total } = await this.compensations.page(scopeOf(ctx), asked, windowOf(page), {
      seesBuyPrices: holds(K.viewBuyPrices),
    });
    const members = await this.members.of(
      scopeOf(ctx),
      rows.flatMap(({ entries }) => entries.map(({ actorId }) => actorId)),
    );
    return { rows: rows.map(compensationView), nextCursor: nextCursorOf(next), total, members };
  }

  @Post(R.compensationEntries)
  @requireAnyPermission(K.recordCompensations, K.correctCompensations)
  async record(@Ctx() ctx: RequestContext, @Param('id') param: string, @Body() body: unknown): Promise<PostedView> {
    const access = await this.gate.requireAny(ctx, [K.recordCompensations, K.correctCompensations]);
    const { kind } = parsed(compensationEntryKindSchema, body);
    await this.gate.require(ctx, ...KEYS_OF_COMPENSATION_ENTRY[kind], K.viewCarrierCash);
    const asked: Asked = { ctx, access, id: compensationIdOf(param), body };
    const entered = {
      amount: () => this.changeExpected(asked),
      payment: () => this.receive(asked),
      'given-back': () => this.giveBack(asked),
      kept: () => this.keep(asked),
      correction: () => this.correct(asked),
    };
    return entered[kind]();
  }

  private async changeExpected({ ctx, access, id, body }: Asked): Promise<PostedView> {
    const { input, request } = keyedRequestOf(compensationAmountBodySchema, targetOf(id), body);
    const requirePermissionTo = (change: AmountChange): void => {
      if (!access.holds(KEY_OF_AMOUNT_CHANGE[change])) throw new ForbiddenError();
    };
    const operation = await this.desk.run(ctx, (caller) =>
      this.entries.changeExpected(caller, id, { ...input, requirePermissionTo }, request),
    );
    return { id: operation?.id ?? null };
  }

  private async receive(asked: Asked): Promise<PostedView> {
    const { ctx, id, body } = asked;
    const { input, request } = keyedRequestOf(duePaymentBodySchema, targetOf(id), body);
    const { amount, walletId, method, note } = input;
    const payment = { amount, walletId, method, occurredAt: new Date(input.occurredAt), note };
    const operation = await this.desk.run(ctx, (caller) => this.entries.receive(caller, id, payment, request));
    return this.posted(asked, walletId, operation);
  }

  private async giveBack(asked: Asked): Promise<PostedView> {
    const { ctx, id, body } = asked;
    const { input, request } = keyedRequestOf(compensationGivenBackBodySchema, targetOf(id), body);
    const { amount, walletId, note } = input;
    const given = { amount, walletId, occurredAt: new Date(input.occurredAt), note };
    const operation = await this.desk.run(ctx, (caller) => this.entries.giveBack(caller, id, given, request));
    return this.posted(asked, walletId, operation);
  }

  private async keep({ ctx, id, body }: Asked): Promise<PostedView> {
    const { input, request } = keyedRequestOf(compensationKeptBodySchema, targetOf(id), body);
    const operation = await this.desk.run(ctx, (caller) => this.entries.keep(caller, id, input, request));
    return { id: operation.id };
  }

  private async correct(asked: Asked): Promise<PostedView> {
    const { ctx, id, body } = asked;
    const { input, request } = keyedRequestOf(dueCorrectionBodySchema, targetOf(id), body);
    const { walletId, ...operation } = await this.desk.run(ctx, (caller) =>
      this.entries.correct(caller, id, input, request),
    );
    return this.posted(asked, walletId, operation);
  }

  private async posted({ ctx, access }: Asked, walletId: string | null, operation: Operation): Promise<PostedView> {
    if (walletId === null) return { id: operation.id };
    const isOverdrawn = await this.overdrafts.afterCommit(scopeOf(ctx), walletId, operation);
    return { id: operation.id, ...(access.seesBalances ? { isOverdrawn } : {}) };
  }
}
