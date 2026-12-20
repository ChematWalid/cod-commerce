import { ORDER_TIMELINE_WRITER, type OrderTimelineWriter } from '@cod/plugin-order-ops';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { AssignmentTimeline, AssignmentTimelineEntry } from '../domain/ports/assignment-timeline.port';

/** {@link AssignmentTimeline} over order-ops' timeline writer: rows of kind `assignment` (D4127, D4404). */
@Injectable()
export class OrderOpsAssignmentTimeline implements AssignmentTimeline {
  constructor(@Inject(ORDER_TIMELINE_WRITER) private readonly writer: OrderTimelineWriter) {}

  append(scope: TenantScope, entry: AssignmentTimelineEntry): Promise<void> {
    return this.writer.append(scope, { ...entry, kind: 'assignment' });
  }
}
