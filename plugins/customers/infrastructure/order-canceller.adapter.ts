import { ORDER_CANCELLER, type OrderCanceller } from '@cod/plugin-order-ops';
import { requestContextOf } from '@cod/plugin-tenancy';
import { type BlockCancelPolicy, type CancelOrderRequest, DomainError, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import type { OrderCancellerPort } from '../application/ports/customers-api.port';
import { BlockCancelRefusedError } from '../domain/errors';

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

  cancelPolicyOf(scope: TenantScope): Promise<BlockCancelPolicy> {
    return this.canceller.blockCancelPolicy(contextOf(scope));
  }

  async check(scope: TenantScope, request: CancelOrderRequest): Promise<void> {
    try {
      await this.canceller.checkBlockCancel(contextOf(scope), request);
    } catch (error: unknown) {
      // order-ops' refusal keeps its code; anything else is a fault.
      if (error instanceof DomainError) throw new BlockCancelRefusedError(error.code);
      throw error;
    }
  }

  cancelForBlock(scope: TenantScope, codOrderId: string, request: CancelOrderRequest): Promise<void> {
    return this.canceller.cancelForBlock(contextOf(scope), codOrderId, request);
  }
}
