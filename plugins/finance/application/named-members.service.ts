import { engineIdOf, type MemberNamesView, type TenantScope } from '@cod/shared';
import type { MemberNames } from '../domain/ports/member-names.port';

export class NamedMembers {
  constructor(private readonly members: MemberNames) {}

  async of(scope: TenantScope, ids: readonly (string | null)[]): Promise<MemberNamesView> {
    const known = new Set(ids.filter((id) => id !== null));
    if (known.size === 0) return {};
    return Object.fromEntries(await this.members.namesOf(scope, [...known].map(engineIdOf)));
  }
}
