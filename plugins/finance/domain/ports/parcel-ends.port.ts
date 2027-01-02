import type { TenantScope } from '@cod/shared';
import type { OrderWithoutEnd } from './held-cash.port';

export interface ParcelEnds {
  giveIds(tx: TenantScope, inIdOrder: readonly OrderWithoutEnd[]): Promise<void>;
}
