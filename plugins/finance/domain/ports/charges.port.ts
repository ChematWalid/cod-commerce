import type { TenantScope } from '@cod/shared';
import type { ChargeEntry, NewCharge } from '../charges/charge';
import type { PageWindow } from '../page';

export interface Charges {
  append(tx: TenantScope, charge: NewCharge): Promise<string>;
  open(scope: TenantScope, carrierAccountId: string): Promise<bigint>;
  find(scope: TenantScope, carrierAccountId: string, id: string): Promise<ChargeEntry | null>;
  about(scope: TenantScope, entryId: string): Promise<readonly ChargeEntry[]>;
  newestFirst(scope: TenantScope, carrierAccountId: string, window: PageWindow): Promise<readonly ChargeEntry[]>;
}
