import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  BUSINESS_TIME_ZONE,
  type CarrierCashSummaryView,
  collectionBodySchema,
  collectionPreviewBodySchema,
  type CollectionPreviewView,
  collectionsQuerySchema,
  type CollectionsView,
  collectionUndoBodySchema,
  type CollectionView,
  dayStartIn,
  FINANCE_ROUTES as R,
  heldOrdersQuerySchema,
  type HeldOrdersView,
  openingBalanceBodySchema,
  type UndoneCollectionView,
} from '@cod/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { CollectionListService } from '../../application/collections/collection-list.service';
import { HeldCashService } from '../../application/collections/held-cash.service';
import { OpeningBalanceService } from '../../application/collections/opening-balance.service';
import { RecordCollectionService } from '../../application/collections/record-collection.service';
import { UndoCollectionService } from '../../application/collections/undo-collection.service';
import { NamedMembers } from '../../application/named-members.service';
import { OverdraftCheck } from '../../application/wallets/overdraft-check.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk, scopeOf } from '../finance-desk';
import { FinanceGate } from '../finance-gate';
import { carrierIdOf, collectionIdOf, keyedRequestOf, parsed } from '../finance-request';
import { FINANCE_KEYS_OF as K } from '../permissions';
import { collectionView } from './collection-view';

const startOf = (day: string): Date => dayStartIn(day, BUSINESS_TIME_ZONE);

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter)
export class CollectionsController {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly held: HeldCashService,
    private readonly payouts: CollectionListService,
    private readonly recording: RecordCollectionService,
    private readonly openings: OpeningBalanceService,
    private readonly undoing: UndoCollectionService,
    private readonly overdrafts: OverdraftCheck,
    private readonly members: NamedMembers,
  ) {}

  @Get(R.cashSummary)
  @requirePermission(K.viewCarrierCash)
  async summary(@Ctx() ctx: RequestContext): Promise<CarrierCashSummaryView> {
    await this.gate.require(ctx, K.viewCarrierCash);
    return this.held.summary(scopeOf(ctx), new Date());
  }

  @Get(R.heldOrders)
  @requirePermission(K.viewCarrierCash)
  async orders(
    @Ctx() ctx: RequestContext,
    @Param('agentId') agentId: string,
    @Query() query: unknown,
  ): Promise<HeldOrdersView> {
    await this.gate.require(ctx, K.viewCarrierCash);
    const { deliveredBefore, cursor: afterId, limit } = parsed(heldOrdersQuerySchema, query);
    const endedBefore = deliveredBefore === undefined ? undefined : startOf(deliveredBefore);
    return this.held.orders(scopeOf(ctx), carrierIdOf(agentId), { endedBefore, afterId, limit });
  }

  @Get(R.payouts)
  @requirePermission(K.viewCarrierCash)
  async list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<CollectionsView> {
    await this.gate.require(ctx, K.viewCarrierCash);
    const { cursor: afterId, limit } = parsed(collectionsQuerySchema, query);
    const { rows, nextAfterId } = await this.payouts.page(scopeOf(ctx), { afterId, limit });
    const members = await this.members.of(
      scopeOf(ctx),
      rows.flatMap(({ actorId, undoneById }) => [actorId, undoneById]),
    );
    return { rows: rows.map(collectionView), nextCursor: nextAfterId, members };
  }

  @Post(R.collections)
  @requirePermission(K.recordCollections)
  async record(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<CollectionView> {
    await this.gate.require(ctx, K.recordCollections, K.viewCarrierCash);
    const { input, request } = keyedRequestOf(collectionBodySchema, 'collection', body);
    const { deliveryAgentId: carrierAccountId, ...payout } = input;
    const { id } = await this.desk.run(ctx, (caller) =>
      this.recording.record(caller, { carrierAccountId, ...payout }, request),
    );
    return this.viewOf(ctx, id);
  }

  @Post(R.collectionPreview)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.recordCollections)
  async preview(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<CollectionPreviewView> {
    await this.gate.require(ctx, K.recordCollections, K.viewCarrierCash);
    const { deliveryAgentId: carrierAccountId, ...payout } = parsed(collectionPreviewBodySchema, body);
    return this.desk.run(ctx, ({ scope }) => this.recording.preview(scope, { carrierAccountId, ...payout }));
  }

  @Post(R.openingBalance)
  @requirePermission(K.correctCarrierBalance)
  async open(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<CollectionView> {
    await this.gate.require(ctx, K.correctCarrierBalance, K.viewCarrierCash);
    const { input, request } = keyedRequestOf(openingBalanceBodySchema, 'opening-balance', body);
    const { deliveryAgentId: carrierAccountId, deliveredBefore, ...opening } = input;
    const endedBefore = startOf(deliveredBefore);
    const { id } = await this.desk.run(ctx, (caller) =>
      this.openings.record(caller, { carrierAccountId, endedBefore, ...opening }, request),
    );
    return this.viewOf(ctx, id);
  }

  @Post(R.collectionUndo)
  @requirePermission(K.undoCollections)
  async undo(
    @Ctx() ctx: RequestContext,
    @Param('collectionId') id: string,
    @Body() body: unknown,
  ): Promise<UndoneCollectionView> {
    const { seesBalances } = await this.gate.require(ctx, K.undoCollections, K.viewCarrierCash);
    const collectionId = collectionIdOf(id);
    const { input, request } = keyedRequestOf(collectionUndoBodySchema, `collection-undo:${collectionId}`, body);
    const operation = await this.desk.run(ctx, (caller) =>
      this.undoing.undo(caller, { collectionId, ...input }, request),
    );
    const undone = await this.viewOf(ctx, collectionId);
    if (undone.walletId === null) return undone;
    const isOverdrawn = await this.overdrafts.afterCommit(scopeOf(ctx), undone.walletId, operation);
    return { ...undone, ...(seesBalances ? { isOverdrawn } : {}) };
  }

  private async viewOf(ctx: RequestContext, id: string): Promise<CollectionView> {
    return collectionView(await this.payouts.one(scopeOf(ctx), id));
  }
}
