import type { AssigneeState } from '@cod/shared';
import type { MemberSkipReason } from './constants';
import type { AssignableMember } from './ports/assignable-members.port';

const viewsStore = ({ ordersView }: AssignableMember, storeId: string): boolean =>
  ordersView !== null && (ordersView.storeAccess === 'all' || ordersView.storeIds.includes(storeId));

/**
 * Why an automatic pick must pass over `member` for an order of `storeId`, or null when they can take it (D4409, R3):
 * not active, stopped receiving, no `orders.view` on the store, or `openCount` already at their limit.
 */
export function skipReasonOf(member: AssignableMember, storeId: string, openCount: number): MemberSkipReason | null {
  if (!member.active) return 'inactive';
  if (!member.receivingOrders) return 'paused';
  if (!viewsStore(member, storeId)) return 'no-order-access';
  if (member.maxOpenOrders !== null && openCount >= member.maxOpenOrders) return 'at-limit';
  return null;
}

/** Whether a manager may hand `member` an order of `storeId` (D4416): limits and "stop receiving" do not apply. */
export function canTakeManually(member: AssignableMember, storeId: string): boolean {
  return member.active && viewsStore(member, storeId);
}

/**
 * What a member's load row shows (D4408): not active, paused (stopped receiving), full, or free to take orders. The
 * store reach is left out: the summary lists every member, whatever stores they see.
 */
export function assigneeStateOf(member: AssignableMember, openCount: number): AssigneeState {
  if (!member.active) return 'inactive';
  if (!member.receivingOrders) return 'paused';
  return member.maxOpenOrders !== null && openCount >= member.maxOpenOrders ? 'at-limit' : 'eligible';
}
