import { type OutboxEventInput, OutboxService } from '@cod/plugin-platform-outbox';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { DOMAIN_EVENT_NAMES, orderPlacedPayloadSchema } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { IntakeScope } from '../domain/intake';
import type { OrderPlacedEvent, OrderPlacedPublisher } from '../domain/ports/intake-effects.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { toRequestContext } from './request-context';

/** The part of the platform outbox this adapter writes through. */
export type OrderPlacedOutboxPort = Pick<OutboxService, 'add'>;

/**
 * The `order.placed` outbox event of a placed order (D3405): about its `cod_order` row, in its store, with the quote
 * hash as the dedupe key (none for a merchant's order, D4108). The payload is checked against the shared contract first,
 * so a malformed one never commits.
 */
export function orderPlacedEvent(scope: IntakeScope, event: OrderPlacedEvent): OutboxEventInput {
  const payload = orderPlacedPayloadSchema.parse(event.payload);
  return {
    topic: DOMAIN_EVENT_NAMES.OrderPlaced,
    aggregateId: event.codOrderId,
    storeId: scope.storeId,
    payload,
    ...(payload.quoteHash === null ? {} : { dedupeKey: payload.quoteHash }),
  };
}

/** {@link OrderPlacedPublisher} on the transactional outbox (ADR 0016): the event commits with the order. */
@Injectable()
export class OutboxOrderPlaced implements OrderPlacedPublisher {
  constructor(@Inject(OutboxService) private readonly outbox: OrderPlacedOutboxPort) {}

  async add(ctx: OperationContext, scope: IntakeScope, event: OrderPlacedEvent): Promise<void> {
    await this.outbox.add(
      new RequestTenantScope(toRequestContext(ctx), scope.businessId),
      orderPlacedEvent(scope, event),
    );
  }
}
