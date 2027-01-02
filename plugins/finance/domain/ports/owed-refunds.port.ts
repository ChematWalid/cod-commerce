import type { TenantScope } from '@cod/shared';

export interface DueWindow {
  readonly from: Date;
  readonly before: Date;
  readonly storeId?: string;
}

/** How many refunds that fell due in a range buyers are still owed. */
export abstract class OwedRefunds {
  abstract owedCount(scope: TenantScope, window: DueWindow): Promise<number>;
}
