import { MemberThrottle, RateLimitedFilter } from '@cod/plugin-rate-limit';
import { requireAnyPermission, RequireJson } from '@cod/plugin-rbac/guard';
import { collectionPreviewBodySchema, type CollectionPreviewView, FINANCE_ROUTES as R } from '@cod/shared';
import { Body, Controller, HttpCode, HttpStatus, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { PreviewCollectionService } from '../../application/collections/preview-collection.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { scopeOf } from '../finance-desk';
import { FinanceGate } from '../finance-gate';
import { parsed, startOfDay } from '../finance-request';
import { FINANCE_KEYS_OF as K } from '../permissions';

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter, RateLimitedFilter)
export class CollectionPreviewController {
  constructor(
    private readonly gate: FinanceGate,
    private readonly throttle: MemberThrottle,
    private readonly previews: PreviewCollectionService,
  ) {}

  @Post(R.collectionPreview)
  @HttpCode(HttpStatus.OK)
  @requireAnyPermission(K.recordCollections, K.correctCarrierBalance)
  async preview(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<CollectionPreviewView> {
    const { holds } = await this.gate.requireAny(ctx, [K.recordCollections, K.correctCarrierBalance]);
    const draft = parsed(collectionPreviewBodySchema, body);
    const isOpening = 'deliveredBefore' in draft;
    await this.gate.require(ctx, isOpening ? K.correctCarrierBalance : K.recordCollections, K.viewCarrierCash);
    const scope = scopeOf(ctx);
    const { businessId } = scope;
    await this.throttle.spend('finance-preview-actor', { businessId, userId: String(ctx.activeUserId) });
    const mayWriteOff = holds(K.correctCarrierBalance);
    const { deliveryAgentId: carrierAccountId, ...asked } = draft;
    if (!('deliveredBefore' in asked))
      return this.previews.payout({ scope, mayWriteOff }, { carrierAccountId, ...asked });
    const { deliveredBefore, ...opening } = asked;
    return this.previews.opening(scope, { carrierAccountId, endedBefore: startOfDay(deliveredBefore), ...opening });
  }
}
