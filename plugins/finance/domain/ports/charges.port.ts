import type { TenantScope } from '@cod/shared';
import type { ChargeEntry, NewCharge, OpenCharges } from '../charges/charge';
import type { PageWindow } from '../page';

export interface Charges {
  append(tx: TenantScope, charge: NewCharge): Promise<string>;
  open(scope: TenantScope, carrierAccountId: string): Promise<OpenCharges>;
  /** What the entries dated before `day` come to, each undo dated like the entry it takes back. */
  onDay(scope: TenantScope, carrierAccountId: string, day: Date): Promise<number>;
  hasPaidInCash(scope: TenantScope, carrierAccountId: string): Promise<boolean>;
  openByCarrier(scope: TenantScope): Promise<ReadonlyMap<string, OpenCharges>>;
  ofCollection(scope: TenantScope, collectionId: string): Promise<readonly ChargeEntry[]>;
  find(scope: TenantScope, carrierAccountId: string, id: string): Promise<ChargeEntry | null>;
  ofDueEntry(scope: TenantScope, dueEntryId: string): Promise<ChargeEntry | null>;
  about(scope: TenantScope, entryId: string): Promise<readonly ChargeEntry[]>;
  newestFirst(scope: TenantScope, carrierAccountId: string, window: PageWindow): Promise<readonly ChargeEntry[]>;
}
