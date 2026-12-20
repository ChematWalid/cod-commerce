import { asOperationContext, HoldReview, type OperationContext } from '@cod/plugin-order-intake';
import type {
  HeldDeviceListQuery,
  HeldDeviceRecord,
  HeldOrderListQuery,
  HeldOrderRecord,
  HeldStoreCount,
  HoldReleaseResult,
  HoldReviewScope,
  StoreId,
  TenantScope,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { SpanStatusCode, trace } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import type { HeldOrdersPort } from '../application/ports/held-orders.port';
import { SPAM_TRACER_NAME } from '../domain/constants';
import { requestOf } from './request-of';
import { OtelSpamSignals } from './spam-signals';

const LOG_CONTEXT = 'SpamHeldOrders';

const ctxOf = (scope: TenantScope): OperationContext => asOperationContext(requestOf(scope));

const reviewScope = (scope: TenantScope, storeIds: readonly StoreId[]): HoldReviewScope => ({
  businessId: scope.businessId,
  storeIds,
});

/**
 * {@link HeldOrdersPort} over order-intake's exported {@link HoldReview} (D4500): spam never reads `intake_hold`. A
 * release runs in a `spam.hold.release` span and its outcome is counted; a failed one is logged by ids.
 */
@Injectable()
export class OrderIntakeHeldOrders implements HeldOrdersPort {
  constructor(
    @Inject(HoldReview) private readonly review: HoldReview,
    @Inject(OtelSpamSignals) private readonly signals: OtelSpamSignals,
  ) {}

  list(scope: TenantScope, storeIds: readonly StoreId[], query: HeldOrderListQuery): Promise<HeldOrderRecord[]> {
    return this.review.list(ctxOf(scope), reviewScope(scope, storeIds), query);
  }

  devices(scope: TenantScope, storeIds: readonly StoreId[], query: HeldDeviceListQuery): Promise<HeldDeviceRecord[]> {
    return this.review.devices(ctxOf(scope), reviewScope(scope, storeIds), query);
  }

  counts(scope: TenantScope, storeIds: readonly StoreId[]): Promise<readonly HeldStoreCount[]> {
    return this.review.counts(ctxOf(scope), reviewScope(scope, storeIds));
  }

  discard(scope: TenantScope, storeIds: readonly StoreId[], holdId: string): Promise<boolean> {
    return this.review.discard(ctxOf(scope), reviewScope(scope, storeIds), holdId);
  }

  release(scope: TenantScope, storeIds: readonly StoreId[], holdId: string): Promise<HoldReleaseResult> {
    return trace.getTracer(SPAM_TRACER_NAME).startActiveSpan('spam.hold.release', async (span) => {
      try {
        const result = await this.review.release(ctxOf(scope), reviewScope(scope, storeIds), holdId);
        this.signals.releaseEnded(result.kind);
        span.setAttribute('spam.release.outcome', result.kind);
        return result;
      } catch (error: unknown) {
        const errorClass = error instanceof Error ? error.name : typeof error;
        const { businessId } = scope;
        Logger.error(JSON.stringify({ event: 'spam.release.failed', holdId, businessId, errorClass }), LOG_CONTEXT);
        this.signals.releaseEnded('failed');
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw error;
      } finally {
        span.end();
      }
    });
  }
}
