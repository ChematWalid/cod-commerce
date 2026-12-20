import { OutboxService } from '@cod/plugin-platform-outbox';
import { assignmentFlaggedPayloadSchema, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { AssignmentFlag, AssignmentFlags } from '../domain/ports/reclaim.port';

/**
 * {@link AssignmentFlags} on the transactional outbox (ADR 0016): the event commits with the hop that flagged the
 * order. No consumer yet: delivery to the business's managers is P7.S3 (precedent `spam.daily-summary`).
 */
@Injectable()
export class OutboxAssignmentFlags implements AssignmentFlags {
  constructor(@Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>) {}

  async flagged(scope: TenantScope, flag: AssignmentFlag): Promise<void> {
    const payload = assignmentFlaggedPayloadSchema.parse(flag);
    await this.outbox.add(scope, {
      topic: 'order.assignment_flagged',
      storeId: payload.storeId,
      aggregateId: payload.codOrderId,
      payload,
    });
  }
}
