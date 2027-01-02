import { OutboxService } from '@cod/plugin-platform-outbox';
import { DOMAIN_EVENT_NAMES, shopNewsPayloadSchema } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { OperationContext } from '../domain/ports/operation-context';
import type { ProjectionNewsPort } from '../domain/ports/projection-news.port';
import type { StoreScope } from '../domain/store-scope';
import { requestScope } from './request-scope';

@Injectable()
export class ProjectionNewsOutbox implements ProjectionNewsPort {
  constructor(@Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>) {}

  async rowsChanged(ctx: OperationContext, scope: StoreScope): Promise<void> {
    const { storeId } = scope;
    await this.outbox.add(requestScope(ctx, scope), {
      topic: DOMAIN_EVENT_NAMES.StorefrontRowsChanged,
      aggregateId: storeId,
      storeId,
      payload: shopNewsPayloadSchema.parse({ storeId }),
    });
  }
}
