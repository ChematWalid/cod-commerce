import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  type CarrierChargesView,
  chargeCorrectionBodySchema,
  chargePaymentBodySchema,
  chargesQuerySchema,
  chargeUndoBodySchema,
  FINANCE_ROUTES as R,
  type PostedView,
} from '@cod/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { ChargeListService } from '../../application/charges/charge-list.service';
import type { CarrierEntryRef } from '../../application/charges/charge-ports';
import { CorrectChargeService } from '../../application/charges/correct-charge.service';
import { PayChargesService } from '../../application/charges/pay-charges.service';
import { UndoPaymentService } from '../../application/charges/undo-payment.service';
import { NamedMembers } from '../../application/named-members.service';
import { OverdraftCheck } from '../../application/wallets/overdraft-check.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk, scopeOf } from '../finance-desk';
import { FinanceGate } from '../finance-gate';
import { carrierIdOf, chargeIdOf, keyedRequestOf, parsed } from '../finance-request';
import { nextCursorOf, windowOf } from '../page-cursor';
import { FINANCE_KEYS_OF as K } from '../permissions';
import { chargeView } from './charge-view';

const refOf = (agentId: string, entryId: string): CarrierEntryRef => ({
  carrierAccountId: carrierIdOf(agentId),
  entryId: chargeIdOf(entryId),
});

const targetOf = (action: string, { carrierAccountId, entryId }: CarrierEntryRef): string =>
  `charge-${action}:${carrierAccountId}:${entryId}`;

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter)
export class ChargesController {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly charges: ChargeListService,
    private readonly payments: PayChargesService,
    private readonly corrections: CorrectChargeService,
    private readonly undos: UndoPaymentService,
    private readonly overdrafts: OverdraftCheck,
    private readonly members: NamedMembers,
  ) {}

  @Get(R.charges)
  @requirePermission(K.viewCarrierCash)
  async list(
    @Ctx() ctx: RequestContext,
    @Param('agentId') agentId: string,
    @Query() query: unknown,
  ): Promise<CarrierChargesView> {
    await this.gate.require(ctx, K.viewCarrierCash);
    const carrierAccountId = carrierIdOf(agentId);
    const window = windowOf(parsed(chargesQuerySchema, query));
    const { rows, next, open } = await this.charges.page(scopeOf(ctx), carrierAccountId, window);
    const members = await this.members.of(
      scopeOf(ctx),
      rows.map(({ actorId }) => actorId),
    );
    return { rows: rows.map(chargeView), nextCursor: nextCursorOf(next), open, members };
  }

  @Post(R.chargePayments)
  @requirePermission(K.payCharges)
  async pay(@Ctx() ctx: RequestContext, @Param('agentId') agentId: string, @Body() body: unknown): Promise<PostedView> {
    const { seesBalances } = await this.gate.require(ctx, K.payCharges, K.viewCarrierCash);
    const carrierAccountId = carrierIdOf(agentId);
    const { input, request } = keyedRequestOf(chargePaymentBodySchema, `charge-payment:${carrierAccountId}`, body);
    const operation = await this.desk.run(ctx, (caller) =>
      this.payments.pay(caller, { ...input, carrierAccountId }, request),
    );
    const isOverdrawn = await this.overdrafts.afterCommit(scopeOf(ctx), input.walletId, operation);
    return { id: operation.id, ...(seesBalances ? { isOverdrawn } : {}) };
  }

  @Post(R.chargeCorrection)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.correctCarrierBalance)
  async correct(
    @Ctx() ctx: RequestContext,
    @Param('agentId') agentId: string,
    @Param('entryId') entryId: string,
    @Body() body: unknown,
  ): Promise<PostedView> {
    await this.gate.require(ctx, K.correctCarrierBalance, K.viewCarrierCash);
    const ref = refOf(agentId, entryId);
    const { input, request } = keyedRequestOf(chargeCorrectionBodySchema, targetOf('correction', ref), body);
    const { amount: billed, note } = input;
    const operation = await this.desk.run(ctx, (caller) =>
      this.corrections.correct(caller, { ...ref, billed, note }, request),
    );
    return { id: operation?.id ?? null };
  }

  @Post(R.chargeUndo)
  @requirePermission(K.undoCollections)
  async undo(
    @Ctx() ctx: RequestContext,
    @Param('agentId') agentId: string,
    @Param('entryId') entryId: string,
    @Body() body: unknown,
  ): Promise<PostedView> {
    await this.gate.require(ctx, K.undoCollections, K.viewCarrierCash);
    const ref = refOf(agentId, entryId);
    const { input, request } = keyedRequestOf(chargeUndoBodySchema, targetOf('undo', ref), body);
    const { id } = await this.desk.run(ctx, (caller) => this.undos.undo(caller, { ...ref, ...input }, request));
    return { id };
  }
}
