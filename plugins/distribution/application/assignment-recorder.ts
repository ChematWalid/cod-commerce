import { type AssignmentHow, assignmentEventPayloadSchema, type AssignmentReason, type TenantScope } from '@cod/shared';
import type { AssignmentTimeline } from '../domain/ports/assignment-timeline.port';

/** One assignee change as the order's timeline keeps it (D4404). */
export interface AssignmentRecord {
  readonly codOrderId: string;
  readonly storeId: string;
  readonly from: string | null;
  readonly to: string | null;
  readonly how: AssignmentHow;
  readonly reason: AssignmentReason;
  readonly ruleId: string | null;
  /** The reclaim hop that made the change, null otherwise. */
  readonly hop: number | null;
  readonly actorKind: 'system' | 'staff';
  readonly actorId: number | null;
}

/** The one place distribution's writers turn an assignee change into a timeline row (Tasks 4, 6, 7). */
export class AssignmentRecorder {
  constructor(private readonly timeline: AssignmentTimeline) {}

  /** Appends the change's `assignment` row, its payload checked by the shared schema, in the caller's transaction. */
  async record(scope: TenantScope, change: AssignmentRecord): Promise<void> {
    const { codOrderId, storeId, from, to, how, reason, ruleId, hop, actorKind, actorId } = change;
    const payload = assignmentEventPayloadSchema.parse({
      fromAssigneeId: from,
      toAssigneeId: to,
      how,
      reason,
      ruleId,
      hop,
    });
    await this.timeline.append(scope, { codOrderId, storeId, actorKind, actorId, payload });
  }
}
