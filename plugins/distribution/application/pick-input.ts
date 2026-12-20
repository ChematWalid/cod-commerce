import type { AssignmentMode, TenantScope } from '@cod/shared';
import type { DecideInput } from '../domain/decide';
import type { AssignableMembers } from '../domain/ports/assignable-members.port';
import type { AssignmentOrderFacts, AssignmentOrders } from '../domain/ports/assignment-orders.port';
import type { AssignmentStore } from '../domain/ports/assignment-store.port';
import type { ProductManagers } from '../domain/ports/product-managers.port';

/** What an automatic pick reads its facts through, on the scope's transaction (M10). */
export interface PickReaders {
  readonly store: Pick<AssignmentStore, 'rulesOf'>;
  readonly orders: Pick<AssignmentOrders, 'openCountsByAssignee'>;
  readonly members: AssignableMembers;
  readonly managers: ProductManagers;
}

/** The order being picked for, under the business's mode and in-turn pointer. */
export interface PickSubject {
  readonly mode: AssignmentMode;
  readonly order: AssignmentOrderFacts;
  readonly pointer: string | null;
}

/**
 * The facts of one automatic pick of `order` (placed or reclaimed), read one after the other on the scope's one
 * connection (napkin Domain #6). Product managers are team-member ids, mapped to administrator ids through the members.
 */
export async function pickInputOf(
  readers: PickReaders,
  scope: TenantScope,
  { mode, order, pointer }: PickSubject,
): Promise<DecideInput> {
  const members = await readers.members.list(scope);
  const rules = await readers.store.rulesOf(scope);
  const managerMemberIds = await readers.managers.of(scope, order.storeId, order.productIds);
  const ids = members.map(({ administratorId }) => administratorId);
  const openCounts = await readers.orders.openCountsByAssignee(scope, ids);
  const productManagerIds = members
    .filter(({ memberId }) => managerMemberIds.includes(memberId))
    .map(({ administratorId }) => administratorId);
  return { mode, order, members, openCounts, rules, productManagerIds, pointer };
}
