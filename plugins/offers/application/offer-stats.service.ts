import type { OfferPerformance } from '@cod/shared';
import { NO_PERFORMANCE } from '../domain/performance';
import type { ActiveStorePort } from '../domain/ports/active-store.port';
import type { OfferPerformanceSource } from '../domain/ports/offer-performance.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { StoreScope } from '../domain/store-scope';
import type { SourceHolder } from './single-source.registry';
import { assertOnChannelOf } from './store-channel';

export interface OfferStatsPorts {
  readonly stores: ActiveStorePort;
  readonly performance: SourceHolder<OfferPerformanceSource>;
}

export class OfferStatsService {
  constructor(private readonly ports: OfferStatsPorts) {}

  /** What each offer of `offerIds` brought its store, zeros for one no order holds. */
  async performanceOf(
    ctx: OperationContext,
    scope: StoreScope,
    offerIds: readonly string[],
  ): Promise<ReadonlyMap<string, OfferPerformance>> {
    await assertOnChannelOf(this.ports.stores, ctx, scope);
    const found = await this.ports.performance.current().performanceOf(ctx, scope, offerIds);
    return new Map(offerIds.map((offerId) => [offerId, found.get(offerId) ?? NO_PERFORMANCE]));
  }
}
