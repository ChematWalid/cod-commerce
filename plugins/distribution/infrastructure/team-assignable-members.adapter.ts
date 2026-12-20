import { type AssignableMemberRecord, AssignableMembersReader } from '@cod/plugin-team';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { AssignableMember, AssignableMembers } from '../domain/ports/assignable-members.port';

/** Team's record as a pick reads it: active = active and not removed; rbac's `selected` reach is `some` stores. */
const memberOf = (record: AssignableMemberRecord): AssignableMember => ({
  memberId: record.memberId,
  administratorId: record.administratorId,
  name: record.name,
  active: record.status === 'active' && record.removedAt === null,
  receivingOrders: record.receivingOrders,
  maxOpenOrders: record.maxOpenOrders,
  ordersView:
    record.ordersView === null
      ? null
      : { storeAccess: record.ordersView.storeAccess === 'all' ? 'all' : 'some', storeIds: record.ordersView.storeIds },
});

/** {@link AssignableMembers} over team's business-scoped reader (D4408); reads on the scope's transaction (M10). */
@Injectable()
export class TeamAssignableMembers implements AssignableMembers {
  constructor(private readonly reader: AssignableMembersReader) {}

  async list(scope: TenantScope): Promise<readonly AssignableMember[]> {
    return (await this.reader.list(scope)).map(memberOf);
  }
}
