import { type OutboxEventInput, OutboxService } from '@cod/plugin-platform-outbox';
import { customerBannedPayloadSchema, DOMAIN_EVENT_NAMES, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { SpamBanEventsPort } from '../application/ports/spam-blocks.port';
import type { SpamBlockRow } from '../domain/spam-block';

/** The part of the platform outbox this adapter writes through. */
export type SpamBanOutboxPort = Pick<OutboxService, 'add'>;

type BanTopic = typeof DOMAIN_EVENT_NAMES.CustomerBanned | typeof DOMAIN_EVENT_NAMES.CustomerUnbanned;

/**
 * The `customer.banned` / `customer.unbanned` event of one block row (D4511): business-wide, so no store; the topic and
 * row id are the dedupe key, as one row is banned and unbanned at most once. The payload is checked first.
 */
export function banEvent(topic: BanTopic, block: SpamBlockRow): OutboxEventInput {
  const payload = customerBannedPayloadSchema.parse({
    blockId: block.id,
    phone: block.kind === 'phone' ? block.value : null,
    deviceKey: block.kind === 'device' ? block.value : null,
    reason: block.reason,
  });
  return { topic, aggregateId: block.id, payload, dedupeKey: `${topic}:${block.id}` };
}

/** {@link SpamBanEventsPort} on the transactional outbox (ADR 0016): the event commits with the block change. */
@Injectable()
export class OutboxSpamBanEvents implements SpamBanEventsPort {
  constructor(@Inject(OutboxService) private readonly outbox: SpamBanOutboxPort) {}

  async banned(scope: TenantScope, block: SpamBlockRow): Promise<void> {
    await this.outbox.add(scope, banEvent(DOMAIN_EVENT_NAMES.CustomerBanned, block));
  }

  async unbanned(scope: TenantScope, block: SpamBlockRow): Promise<void> {
    await this.outbox.add(scope, banEvent(DOMAIN_EVENT_NAMES.CustomerUnbanned, block));
  }
}
