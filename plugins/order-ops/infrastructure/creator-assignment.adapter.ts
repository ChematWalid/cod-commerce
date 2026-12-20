import { CodOrderAssignmentWriter } from '@cod/plugin-order-intake';
import { assignmentEventPayloadSchema, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AdministratorService, Permission } from '@vendure/core';
import { ORDER_TIMELINE_WRITER } from '../application/order-timeline-writer';
import type { CreatedOrder, CreatorAssignmentPort } from '../domain/ports/creator-assignment.port';
import type { OrderTimelineWriter } from '../domain/ports/order-event-store.port';
import { actionContextOf } from './order-store-channels';
import { administratorIdOf } from './settings-activity.adapter';

/**
 * {@link CreatorAssignmentPort} over intake's assignment writer and the order's timeline (D4412): the creator becomes
 * the assignee of a never-assigned order (`auto`, reason `creator`, the creator as actor). A platform superadmin, or a
 * request with no administrator, is no member of the business and is left out.
 */
@Injectable()
export class CreatorAssignment implements CreatorAssignmentPort {
  constructor(
    private readonly administrators: AdministratorService,
    private readonly writer: CodOrderAssignmentWriter,
    @Inject(ORDER_TIMELINE_WRITER) private readonly timeline: OrderTimelineWriter,
  ) {}

  async assignCreator(scope: TenantScope, { codOrderId, storeId }: CreatedOrder): Promise<void> {
    const ctx = actionContextOf(scope);
    if (ctx.userHasPermissions([Permission.SuperAdmin])) return;
    const actorId = await administratorIdOf(this.administrators, ctx);
    if (actorId === null) return;
    const toAssigneeId = String(actorId);
    const change = { assigneeId: toAssigneeId, at: new Date(), resetHops: false, onlyIfNeverAssigned: true };
    if ((await this.writer.assign(scope, codOrderId, change)) !== 'assigned') return;
    const payload = assignmentEventPayloadSchema.parse({
      fromAssigneeId: null,
      toAssigneeId,
      how: 'auto',
      reason: 'creator',
      ruleId: null,
      hop: null,
    });
    await this.timeline.append(scope, {
      codOrderId,
      storeId,
      kind: 'assignment',
      actorKind: 'staff',
      actorId,
      payload,
    });
  }
}
