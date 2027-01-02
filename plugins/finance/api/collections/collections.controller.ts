import { MemberThrottle, RateLimitedFilter } from '@cod/plugin-rate-limit';
import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  type CarrierCashSummaryView,
  collectionBodySchema,
  collectionsQuerySchema,
  type CollectionsView,
  collectionUndoBodySchema,
  type CollectionView,
  FINANCE_ROUTES as R,
  heldOrdersQuerySchema,
  type HeldOrdersView,
  openingBalanceBodySchema,
  type UndoneCollectionView,
} from '@cod/shared';
import { Body, Controller, Get, Param, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { CollectionListService } from '../../application/collections/collection-list.service';
import { HeldCashService } from '../../application/collections/held-cash.service';
import { OpeningBalanceService } from '../../application/collections/opening-balance.service';
import { RecordCollectionService } from '../../application/collections/record-collection.service';
import { UndoCollectionService } from '../../application/collections/undo-collection.service';
import { NamedMembers } from '../../application/named-members.service';
import { OverdraftCheck } from '../../application/wallets/overdraft-check.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk, memberOf, scopeOf } from '../finance-desk';
import { FinanceGate } from '../finance-gate';
import { carrierIdOf, collectionIdOf, keyedRequestOf, parsed, startOfDay } from '../finance-request';
import { nextCursorOf, windowOf } from '../page-cursor';
import { FINANCE_KEYS_OF as K } from '../permissions';
import { collectionView } from './collection-view';

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter, RateLimitedFilter)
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
    private readonly throttle: MemberThrottle,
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
    const endedBefore = deliveredBefore === undefined ? undefined : startOfDay(deliveredBefore);
    return this.held.orders(scopeOf(ctx), carrierIdOf(agentId), { endedBefore, afterId, limit });
  }

  @Get(R.payouts)
  @requirePermission(K.viewCarrierCash)
  async list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<CollectionsView> {
    await this.gate.require(ctx, K.viewCarrierCash);
    const { rows, next } = await this.payouts.page(scopeOf(ctx), windowOf(parsed(collectionsQuerySchema, query)));
    const members = await this.members.of(
      scopeOf(ctx),
      rows.flatMap(({ actorId, undoneById }) => [actorId, undoneById]),
    );
    return { rows: rows.map(collectionView), nextCursor: nextCursorOf(next), members };
  }

  @Post(R.collections)
  @requirePermission(K.recordCollections)
  async record(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<CollectionView> {
    const { holds } = await this.gate.requireAsking(
      ctx,
      [K.recordCollections, K.viewCarrierCash],
      [K.correctCarrierBalance],
    );
    const mayWriteOff = holds(K.correctCarrierBalance);
    const { input, request } = keyedRequestOf(collectionBodySchema, 'collection', body);
    await this.throttle.spend('finance-collection-actor', memberOf(ctx));
    const { deliveryAgentId: carrierAccountId, occurredAt: receivedAt, ...payout } = input;
    const occurredAt = receivedAt === undefined ? undefined : new Date(receivedAt);
    const { id } = await this.desk.run(ctx, (caller) =>
      this.recording.record({ ...caller, mayWriteOff }, { carrierAccountId, occurredAt, ...payout }, request),
    );
    return this.viewOf(ctx, id);
  }

  @Post(R.openingBalance)
  @requirePermission(K.correctCarrierBalance)
  async open(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<CollectionView> {
    await this.gate.require(ctx, K.correctCarrierBalance, K.viewCarrierCash);
    const { input, request } = keyedRequestOf(openingBalanceBodySchema, 'opening-balance', body);
    await this.throttle.spend('finance-collection-actor', memberOf(ctx));
    const { deliveryAgentId: carrierAccountId, deliveredBefore, ...opening } = input;
    const endedBefore = startOfDay(deliveredBefore);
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
    await this.throttle.spend('finance-collection-actor', memberOf(ctx));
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
