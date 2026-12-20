import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import { isSnowflake, orderPlacedPayloadSchema, type QueueName, type TenantScope } from '@cod/shared';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { AssignPlacedService } from '../application/assign-placed.service';
import { AssignmentSettingsInvalidError } from '../domain/errors';
import { OtelDistributionSignals } from './metrics/otel-distribution-signals';

/** The consumer's name: part of every delivery's job id. */
export const ASSIGN_CONSUMER_NAME = 'distribution-assign';
/** Order side effects run on this pool (D4411): a pick is a few reads and one write. */
const ASSIGN_QUEUE: QueueName = 'order-effects';
const LOG_CONTEXT = 'DistributionAssignConsumer';

/**
 * Hands every placed order to a member (D4411): `order.placed` from the storefront, a released spam hold or the
 * dashboard, its `aggregateId` the order's id. The pick runs in the delivery's transaction with its scope, so a repeat
 * finds the order assigned and writes nothing. A malformed delivery is parked; settings that no longer parse skip the
 * order (a retry would fail the same way) and are logged for the merchant's fix.
 */
@Injectable()
export class OrderPlacedConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    @Inject(AssignPlacedService) private readonly service: AssignPlacedService,
    @Inject(OtelDistributionSignals) private readonly signals: OtelDistributionSignals,
  ) {}

  onModuleInit(): void {
    const consumer: OutboxConsumer = {
      name: ASSIGN_CONSUMER_NAME,
      topics: ['order.placed'],
      queue: ASSIGN_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  /** Handles one delivery in its transaction; `scope` is the delivery's business and carries the transaction. */
  async handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    const codOrderId = delivery.aggregateId;
    if (
      !orderPlacedPayloadSchema.safeParse(delivery.payload).success ||
      codOrderId === null ||
      !isSnowflake(codOrderId)
    ) {
      Logger.warn(JSON.stringify({ event: 'distribution.consumer.parked', outboxId: delivery.outboxId }), LOG_CONTEXT);
      throw new OutboxParkError('the order.placed delivery is malformed');
    }
    try {
      await this.service.assign(scope, codOrderId);
    } catch (error: unknown) {
      if (!(error instanceof AssignmentSettingsInvalidError)) throw error;
      this.signals.settingsInvalid();
      const line = {
        event: 'distribution.settings.invalid',
        businessId: scope.businessId,
        outboxId: delivery.outboxId,
      };
      Logger.warn(JSON.stringify(line), LOG_CONTEXT);
    }
  }
}
