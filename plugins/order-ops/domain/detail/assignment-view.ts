import { assignmentEventPayloadSchema, type OrderDetailAssignment } from '@cod/shared';
import type { OrderAssignmentState } from '../ports/order-detail.port';
import type { OrderEventRow } from '../ports/order-event-store.port';

/**
 * The detail's assignment block (D4404, D4418) from the order's reclaim state and its latest `assignment` rows, oldest
 * first as the timeline reads them: the latest row says how and why, the history lists them newest first.
 *
 * @throws {z.ZodError} when a row's payload is not the shared assignment payload.
 */
export function assignmentViewOf(state: OrderAssignmentState, rows: readonly OrderEventRow[]): OrderDetailAssignment {
  const changes = rows.map((row) => ({ row, payload: assignmentEventPayloadSchema.parse(row.payload) }));
  const latest = changes.at(-1)?.payload;
  return {
    how: latest?.how ?? null,
    reason: latest?.reason ?? null,
    ruleId: latest?.ruleId ?? null,
    hops: state.hops,
    flagged: state.flagged,
    assignedAt: state.assignedAt,
    history: changes.reverse().map(({ row, payload }) => ({
      at: row.occurredAt,
      fromAssigneeId: payload.fromAssigneeId,
      toAssigneeId: payload.toAssigneeId,
      how: payload.how,
      reason: payload.reason,
      actorKind: row.actorKind,
      actorId: row.actorId === null ? null : String(row.actorId),
    })),
  };
}

/** The administrators the block names: the assignee, and each change's from, to and actor. */
export function assignmentPeopleOf(assigneeId: string | null, view: OrderDetailAssignment): number[] {
  const ids = view.history.flatMap(({ fromAssigneeId, toAssigneeId, actorId }) => [
    fromAssigneeId,
    toAssigneeId,
    actorId,
  ]);
  // eslint-disable-next-line cod-ids/no-numeric-id -- Vendure core id: an int4 column value, exact as a number
  return [assigneeId, ...ids].flatMap((id) => (id === null ? [] : [Number(id)]));
}
