import type { TenantScope } from '@cod/shared';

export interface FinanceCaller {
  readonly scope: TenantScope;
  readonly actorId: number | undefined;
}
