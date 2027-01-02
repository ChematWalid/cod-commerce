import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { IsNull, MoreThan } from 'typeorm';
import { TeamMemberEntity } from './team-member.entity';

export interface BaseSalary {
  readonly memberId: string;
  readonly amount: number;
}

/** The monthly base salary of each active member who has one, whole DZD; it checks no permission. */
@Injectable()
export class BaseSalariesReader {
  private readonly members: TenantRepository<TeamMemberEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.members = repositories.for(TeamMemberEntity);
  }

  async ofActive(scope: TenantScope): Promise<readonly BaseSalary[]> {
    const paid = await this.members.find(scope, {
      where: { status: 'active', removedAt: IsNull(), baseSalary: MoreThan(0) },
      order: { id: 'ASC' },
    });
    return paid.map(({ id, baseSalary }) => ({ memberId: id, amount: baseSalary }));
  }
}
