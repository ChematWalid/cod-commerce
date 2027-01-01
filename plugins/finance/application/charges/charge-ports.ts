import type { TenantScope } from '@cod/shared';
import type { ChargeEntry } from '../../domain/charges/charge';
import { CarrierNotFoundError, ChargeNotFoundError } from '../../domain/errors';
import type { CarrierLock } from '../../domain/ports/carrier-lock.port';
import type { Carriers } from '../../domain/ports/carriers.port';
import type { ChargeSignals } from '../../domain/ports/charge-signals.port';
import type { Charges } from '../../domain/ports/charges.port';
import type { FinanceActivityLog } from '../../domain/ports/finance-activity.port';
import type { FinanceSettings } from '../../domain/ports/finance-settings.port';
import type { FinanceKeys } from '../../domain/ports/keys.port';
import type { Ledger } from '../../domain/ports/ledger.port';

export interface ChargePorts {
  readonly carriers: Carriers;
  readonly lock: CarrierLock;
  readonly charges: Charges;
  readonly settings: FinanceSettings;
  readonly ledger: Ledger;
  readonly keys: FinanceKeys;
  readonly activity: FinanceActivityLog;
  readonly signals: ChargeSignals;
}

export interface CarrierEntryRef {
  readonly carrierAccountId: string;
  readonly entryId: string;
}

export async function requireCarrier(carriers: Carriers, scope: TenantScope, carrierAccountId: string): Promise<void> {
  if (!(await carriers.exists(scope, carrierAccountId))) throw new CarrierNotFoundError();
}

export async function lockedEntry(
  { carriers, lock, charges }: ChargePorts,
  tx: TenantScope,
  { carrierAccountId, entryId }: CarrierEntryRef,
): Promise<ChargeEntry> {
  await requireCarrier(carriers, tx, carrierAccountId);
  await lock.hold(tx, carrierAccountId);
  const entry = await charges.find(tx, carrierAccountId, entryId);
  if (entry === null) throw new ChargeNotFoundError();
  return entry;
}
