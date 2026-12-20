import { ORDER_CANCELLER, type OrderCanceller } from '@cod/plugin-order-ops';
import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import type { OrderCancellerPort } from '../application/ports/customers-api.port';

const contextOf = (scope: TenantScope): RequestContext => {
  const ctx = requestContextOf(scope);
  if (ctx === undefined) throw new Error('A customers scope carries no request context');
  return ctx;
};

/** {@link OrderCancellerPort} on order-ops' `ORDER_CANCELLER` (D4705), with the request the scope carries. */
@Injectable()
export class OrderOpsCanceller implements OrderCancellerPort {
  constructor(@Inject(ORDER_CANCELLER) private readonly canceller: OrderCanceller<RequestContext>) {}

  cancelStoresOf(scope: TenantScope): Promise<readonly string[]> {
    return this.canceller.cancelStoresOf(contextOf(scope));
  }

  cancelForBlock(scope: TenantScope, codOrderId: string): Promise<void> {
    return this.canceller.cancelForBlock(contextOf(scope), codOrderId);
  }
}
