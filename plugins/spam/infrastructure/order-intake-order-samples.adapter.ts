import { asOperationContext, OrderSamples } from '@cod/plugin-order-intake';
import type { StoreId, TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { OrderSample, OrderSamplesPort } from '../application/ports/order-samples.port';
import { requestOf } from './request-of';

/** {@link OrderSamplesPort} over order-intake's exported {@link OrderSamples} (D4606): spam never reads `cod_order`. */
@Injectable()
export class OrderIntakeOrderSamples implements OrderSamplesPort {
  constructor(@Inject(OrderSamples) private readonly samples: OrderSamples) {}

  recent(scope: TenantScope, storeId: StoreId, since: Date, limit: number): Promise<readonly OrderSample[]> {
    return this.samples.recent(asOperationContext(requestOf(scope)), scope, storeId, { since, limit });
  }
}
