import { OutboxService } from '@cod/plugin-platform-outbox';
import { DOMAIN_EVENT_NAMES, shopNewsPayloadSchema } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { OperationContext } from '../domain/ports/operation-context';
import type { PriceNewsPort } from '../domain/ports/price-news.port';
import type { StoreScope } from '../domain/store-scope';
import { requestScope } from './request-scope';

@Injectable()
export class PriceNewsOutbox implements PriceNewsPort {
  constructor(@Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>) {}

  async pricesChanged(ctx: OperationContext, scope: StoreScope): Promise<void> {
    const { storeId } = scope;
    await this.outbox.add(requestScope(ctx, scope), {
      topic: DOMAIN_EVENT_NAMES.DeliveryPricesChanged,
      aggregateId: storeId,
      storeId,
      payload: shopNewsPayloadSchema.parse({ storeId }),
    });
  }
}
