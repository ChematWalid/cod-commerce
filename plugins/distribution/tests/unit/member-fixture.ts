import type { AssignableMember } from '../../domain/ports/assignable-members.port';

/** An active, receiving member with `orders.view` on every store and no limit, unless `overrides` says otherwise. */
export const member = (administratorId: string, overrides: Partial<AssignableMember> = {}): AssignableMember => ({
  memberId: `m${administratorId}`,
  administratorId,
  name: null,
  active: true,
  receivingOrders: true,
  maxOpenOrders: null,
  ordersView: { storeAccess: 'all', storeIds: [] },
  ...overrides,
});
