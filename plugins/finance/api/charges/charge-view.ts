import type { CarrierChargeView } from '@cod/shared';
import type { ChargeEntry } from '../../domain/charges/charge';

export const chargeView = (entry: ChargeEntry): CarrierChargeView => ({
  id: entry.id,
  occurredAt: entry.occurredAt.toISOString(),
  kind: entry.kind,
  amount: entry.amount,
  storeId: entry.storeId,
  codOrderId: entry.codOrderId,
  parcelId: entry.parcelId,
  aboutEntryId: entry.aboutEntryId,
  actorId: entry.actorId,
  note: entry.note,
});
