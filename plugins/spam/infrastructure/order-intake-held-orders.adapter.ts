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
import type { HeldOrdersPort } from '../application/ports/held-orders.port';
import { requestOf } from './request-of';

const ctxOf = (scope: TenantScope): OperationContext => asOperationContext(requestOf(scope));

const reviewScope = (scope: TenantScope, storeIds: readonly StoreId[]): HoldReviewScope => ({
  businessId: scope.businessId,
  storeIds,
});

/** {@link HeldOrdersPort} over order-intake's exported {@link HoldReview} (D4500): spam never reads `intake_hold`. */
@Injectable()
export class OrderIntakeHeldOrders implements HeldOrdersPort {
  constructor(@Inject(HoldReview) private readonly review: HoldReview) {}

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
    return this.review.release(ctxOf(scope), reviewScope(scope, storeIds), holdId);
  }
}
