import type { TenantScope } from '@cod/shared';
import type { HeldOrder } from '../collections/coverage';

export interface ParcelEnds {
  endIdOf(tx: TenantScope, order: Pick<HeldOrder, 'id' | 'orderNumber'>): Promise<string | null>;
}
