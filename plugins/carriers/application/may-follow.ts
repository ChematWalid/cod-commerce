import type { ParcelDoubtView, TenantScope } from '@cod/shared';
import { isLiveParcel, type ParcelRecord } from '../domain/parcel';
import type { UnitsAsSent } from '../domain/ports/doubt.port';
import type { OwnOrder } from './own-order';

export interface AheadPorts {
  readonly units: UnitsAsSent;
  readonly ownOrder: Pick<OwnOrder, 'planFor'>;
}

export type Ahead = Pick<ParcelDoubtView, 'leadsTo' | 'blockedBy'>;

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

export async function aheadOf(
  { units, ownOrder }: AheadPorts,
  scope: TenantScope,
  parcel: ParcelRecord,
  ofOrder: readonly ParcelRecord[],
): Promise<Ahead> {
  if (await orderMayFollow(units, scope, parcel, ofOrder)) return { leadsTo: 'thisOrder', blockedBy: null };
  const { kind } = await ownOrder.planFor(scope, parcel, ofOrder);
  if (kind === 'possible') return { leadsTo: 'ownOrder', blockedBy: null };
  return { leadsTo: null, blockedBy: kind === 'none' ? null : kind };
}

export const noOrderCanEverFollow = ({ leadsTo, blockedBy }: Ahead): boolean =>
  leadsTo === null && blockedBy !== 'siblingLeaving';
