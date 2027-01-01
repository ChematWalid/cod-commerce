import type { TenantScope } from '@cod/shared';
import type { ChargeEntry } from '../charges/charge';

export interface CorrectedChargeFacts extends Pick<
  ChargeEntry,
  'kind' | 'carrierAccountId' | 'storeId' | 'codOrderId' | 'parcelId'
> {
  readonly entryId: string;
  readonly aboutEntryId: string;
}

export interface ChargeSignals {
  corrected(tx: TenantScope, facts: CorrectedChargeFacts): Promise<void>;
}
