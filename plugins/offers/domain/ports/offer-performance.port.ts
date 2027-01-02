import type { OfferPerformance } from '@cod/shared';
import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context.port';

/** What the offers of a store brought, by offer id; an offer no order of the store holds may be left out. */
export interface OfferPerformanceSource {
  performanceOf(
    ctx: OperationContext,
    scope: StoreScope,
    offerIds: readonly string[],
  ): Promise<ReadonlyMap<string, OfferPerformance>>;
}

/** Takes the one {@link OfferPerformanceSource} of the server and refuses a second. */
export interface OfferPerformanceRegistrar {
  register(source: OfferPerformanceSource): void;
}
