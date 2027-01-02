import type { TenantScope } from '@cod/shared';
import { isLiveParcel, type ParcelRecord } from '../domain/parcel';
import type { UnitsAsSent } from '../domain/ports/doubt.port';

export async function orderMayFollow(
  units: UnitsAsSent,
  scope: TenantScope,
  { codOrderId, storeId, fulfilmentId }: ParcelRecord,
  ofOrder: readonly ParcelRecord[],
): Promise<boolean> {
  if (fulfilmentId === null || ofOrder.some(isLiveParcel)) return false;
  const sent = { codOrderId, storeId, fulfilmentId };
  return (await units.stillHeld(scope, sent)) || units.leftByHand(scope, sent);
}
