import type { TenantScope } from '@cod/shared';

export interface MemberNames {
  namesOf(scope: TenantScope, ids: readonly number[]): Promise<ReadonlyMap<number, string>>;
}
