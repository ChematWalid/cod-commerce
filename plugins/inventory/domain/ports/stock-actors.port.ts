import type { TenantScope } from '@cod/shared';

export abstract class StockActors {
  abstract idIn(scope: TenantScope): Promise<number | null>;
}
