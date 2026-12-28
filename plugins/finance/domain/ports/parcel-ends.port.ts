import type { TenantScope } from '@cod/shared';

export interface ParcelEnds {
  endIdOf(tx: TenantScope, codOrderId: string): Promise<string | null>;
}
