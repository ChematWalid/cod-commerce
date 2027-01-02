import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  type AdOfProductView,
  adsOfProductQuerySchema,
  adSpendBodySchema,
  type AdSpendsView,
  bookedCorrectionBodySchema,
  bookedDaysQuerySchema,
  FINANCE_ROUTES as R,
  type PostedView,
} from '@cod/shared';
import { Body, Controller, Get, Inject, Param, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import {
  AD_SPEND_CORRECTIONS,
  CorrectBookedAmountService,
} from '../../application/costs/correct-booked-amount.service';
import { CostListsService } from '../../application/costs/cost-lists.service';
import { RecordAdSpendService } from '../../application/costs/record-ad-spend.service';
import { NamedMembers } from '../../application/named-members.service';
import { OverdraftCheck } from '../../application/wallets/overdraft-check.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk, scopeOf } from '../finance-desk';
import { FinanceGate } from '../finance-gate';
import { adSpendIdOf, keyedRequestOf, parsed } from '../finance-request';
import { nextCursorOf, windowOf } from '../page-cursor';
import { FINANCE_KEYS_OF as K } from '../permissions';
import { postedView } from '../posted-view';
import { recordersOf } from './recorders';

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter)
export class AdSpendController {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly lists: CostListsService,
    private readonly members: NamedMembers,
    private readonly recording: RecordAdSpendService,
    @Inject(AD_SPEND_CORRECTIONS) private readonly corrections: CorrectBookedAmountService,
    private readonly overdrafts: OverdraftCheck,
  ) {}

  @Get(R.adSpend)
  @requirePermission(K.viewAdSpend)
  async list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<AdSpendsView> {
    await this.gate.require(ctx, K.viewAdSpend);
    const { from, to, ...page } = parsed(bookedDaysQuerySchema, query);
    const scope = scopeOf(ctx);
    const { rows, next } = await this.lists.adSpends(scope, { from, to }, windowOf(page));
    const members = await this.members.of(scope, recordersOf(rows));
    return { rows, nextCursor: nextCursorOf(next), members };
  }

  @Get(R.adsOfProduct)
  @requirePermission(K.recordAdSpend)
  async adsOfProduct(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<readonly AdOfProductView[]> {
    await this.gate.require(ctx, K.recordAdSpend);
    return this.lists.adsOf(scopeOf(ctx), parsed(adsOfProductQuerySchema, query).productId);
  }

  @Post(R.adSpend)
  @requirePermission(K.recordAdSpend)
  async record(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<PostedView> {
    const access = await this.gate.require(ctx, K.recordAdSpend);
    const { input, request } = keyedRequestOf(adSpendBodySchema, 'ad-spend', body);
    const { storeId = null, productId = null, adId = null, walletId = null, note = null, ...spent } = input;
    if (walletId !== null) await this.gate.require(ctx, K.recordEntries);
    const spend = { ...spent, storeId, productId, adId, walletId, note };
    const operation = await this.desk.run(ctx, (caller) => this.recording.record(caller, spend, request));
    return postedView(this.overdrafts, ctx, access, { operation, walletId });
  }

  @Post(R.adSpendCorrection)
  @requirePermission(K.correctAdSpend)
  async correct(@Ctx() ctx: RequestContext, @Param('id') param: string, @Body() body: unknown): Promise<PostedView> {
    const access = await this.gate.require(ctx, K.correctAdSpend, K.viewAdSpend);
    const id = adSpendIdOf(param);
    const { input, request } = keyedRequestOf(bookedCorrectionBodySchema, `ad-spend:${id}`, body);
    const corrected = await this.desk.run(ctx, (caller) => this.corrections.correct(caller, id, input, request));
    return postedView(this.overdrafts, ctx, access, corrected);
  }
}
