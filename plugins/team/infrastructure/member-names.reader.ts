import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { activityNameOf } from '../domain/member-activity';
import { TeamMemberEntity } from './team-member.entity';

/** The name of each member by id, or the address of one without a name, removed members included; it checks no permission. */
@Injectable()
export class MemberNamesReader {
  private readonly members: TenantRepository<TeamMemberEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.members = repositories.for(TeamMemberEntity);
  }

  async of(scope: TenantScope, memberIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const members = await this.members.find(scope, { where: { id: In([...memberIds]) } });
    return new Map(members.map((member) => [member.id, activityNameOf(member) ?? member.email]));
  }
}
