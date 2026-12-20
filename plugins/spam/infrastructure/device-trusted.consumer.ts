import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import { deviceTrustedPayloadSchema, type QueueName, type TenantScope } from '@cod/shared';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { SpamListsService } from '../application/spam-lists.service';
import { TrustedDevicesFullError } from '../domain/errors';

/** The consumer's name: part of every delivery's job id. */
export const DEVICE_TRUSTED_CONSUMER_NAME = 'spam-device-trusted';
/** Order side effects run on this pool already (D4511): a trust is one small write. */
const DEVICE_TRUSTED_QUEUE: QueueName = 'order-effects';
const LOG_CONTEXT = 'SpamDeviceTrustedConsumer';

/**
 * Persists a `device.trusted` event (D4511, published by order-ops when a team member marks a device) as a trusted
 * device of the event's business, in the delivery's transaction: a repeat finds it trusted. A malformed payload is
 * parked; a business already at the cap is logged and acknowledged, since a retry would never succeed.
 */
@Injectable()
export class DeviceTrustedConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    @Inject(SpamListsService) private readonly lists: SpamListsService,
  ) {}

  onModuleInit(): void {
    const consumer: OutboxConsumer = {
      name: DEVICE_TRUSTED_CONSUMER_NAME,
      topics: ['device.trusted'],
      queue: DEVICE_TRUSTED_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  /** Handles one delivery in its transaction; `scope` is the delivery's business. */
  async handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    const parsed = deviceTrustedPayloadSchema.safeParse(delivery.payload);
    if (!parsed.success) throw new OutboxParkError('the device.trusted payload is malformed');
    try {
      // The payload is order-ops' contract (P4.S1 owns `device.trusted`); its `deviceId` is the spam device key (D4516).
      await this.lists.trustDevice(scope, parsed.data.deviceId);
    } catch (error: unknown) {
      if (!(error instanceof TrustedDevicesFullError)) throw error;
      Logger.warn(
        `device.trusted ${delivery.outboxId} of business ${delivery.businessId} skipped: ${error.message}`,
        LOG_CONTEXT,
      );
    }
  }
}
