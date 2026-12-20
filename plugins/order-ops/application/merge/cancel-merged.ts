import type { TenantScope } from '@cod/shared';
import { OrderMergeNotPendingError } from '../../domain/merge/errors';
import type { ActionOrder, OrderMovePort } from '../../domain/ports/order-actions.port';
import { CANCEL_GROUP_MERGED } from '../../domain/signals/constants';

/**
 * Cancels `order`, merged into its twin (D4803): the system's cancel with no reason, so the business's reason policy
 * does not apply, and `note` naming the kept order. The move releases its stock; the merge writes the one activity row.
 *
 * @throws {OrderMergeNotPendingError} unless the order is pending, never a silent no-op.
 */
export async function cancelMerged(
  moves: OrderMovePort,
  scope: TenantScope,
  order: ActionOrder,
  note: string,
): Promise<void> {
  if (order.status !== 'Pending') throw new OrderMergeNotPendingError();
  const cancel = { reasonId: null, note, source: 'system', reasonGroup: CANCEL_GROUP_MERGED } as const;
  await moves.move(scope, order, 'Cancelled', { cancel });
}
