import { AssignableMembersReader } from '@cod/plugin-team';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { CarrierMember, CarrierMembers } from '../domain/ports/account-guards.port';

/** {@link CarrierMembers} over team's business-scoped reader; a member with no administrator account is not listed. */
@Injectable()
export class TeamCarrierMembers implements CarrierMembers {
  constructor(private readonly reader: AssignableMembersReader) {}

  async list(scope: TenantScope): Promise<CarrierMember[]> {
    return (await this.reader.list(scope)).map(({ administratorId, name, status, removedAt }) => ({
      id: administratorId,
      name,
      active: status === 'active' && removedAt === null,
    }));
  }
}
