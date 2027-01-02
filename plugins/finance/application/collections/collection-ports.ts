import type { CarrierHeldView, TenantScope } from '@cod/shared';
import type { OpenCharges } from '../../domain/charges/charge';
import { covered, type CoveredOrder, type HeldOrder, heldKeyOf } from '../../domain/collections/coverage';
import { HeldChangedError } from '../../domain/errors';
import type { CollectionEvents, CollectionSignals } from '../../domain/ports/collection-events.port';
import type { Collections } from '../../domain/ports/collections.port';
import type { HeldCash, HeldTotals } from '../../domain/ports/held-cash.port';
import type { ParcelEnds } from '../../domain/ports/parcel-ends.port';
import type { Wallets } from '../../domain/ports/wallets.port';
import { type ChargePorts, requireCarrier } from '../charges/charge-ports';

export interface CollectionPorts extends Omit<ChargePorts, 'settings' | 'signals'> {
  readonly cash: HeldCash;
  readonly ends: ParcelEnds;
  readonly collections: Collections;
  readonly wallets: Wallets;
  readonly events: CollectionEvents;
  readonly signals: CollectionSignals;
}

export interface HeldAsRead {
  readonly carrierAccountId: string;
  readonly heldKey: string;
  readonly leaveOutOrderIds?: readonly string[];
  readonly endedBefore?: Date;
}

export const heldViewOf = ({ amount, orderCount, fingerprint }: HeldTotals, open: OpenCharges): CarrierHeldView => ({
  held: String(amount),
  orderCount,
  heldKey: heldKeyOf(fingerprint, open),
  openCharges: String(open.amount),
});

function includedIn({ leaveOutOrderIds, endedBefore }: HeldAsRead) {
  const leftOut = new Set(leaveOutOrderIds);
  return ({ id, endedAt }: Pick<HeldOrder, 'id' | 'endedAt'>): boolean =>
    !leftOut.has(id) && (endedBefore === undefined || endedAt < endedBefore);
}

interface HeldNow {
  readonly orders: readonly HeldOrder[];
  readonly open: number;
}

export async function readHeldAsRead(
  { carriers, cash, charges }: Pick<CollectionPorts, 'carriers' | 'cash' | 'charges'>,
  scope: TenantScope,
  read: HeldAsRead,
): Promise<HeldNow> {
  const { carrierAccountId, heldKey } = read;
  await requireCarrier(carriers, scope, carrierAccountId);
  const orders = await cash.allHeld(scope, carrierAccountId);
  const totals = await cash.heldBy(scope, carrierAccountId);
  const open = await charges.open(scope, carrierAccountId);
  const now = heldViewOf(totals, open);
  if (now.heldKey !== heldKey) throw new HeldChangedError(now);
  return { orders: orders.filter(includedIn(read)), open: Number(open.amount) };
}

export async function lockHeldAsRead(
  { carriers, ends, cash, lock, charges, signals }: CollectionPorts,
  tx: TenantScope,
  read: HeldAsRead,
): Promise<{ readonly orders: readonly CoveredOrder[]; readonly open: number }> {
  const { carrierAccountId, heldKey } = read;
  const isIncluded = includedIn(read);
  await requireCarrier(carriers, tx, carrierAccountId);
  const withoutEnd = await cash.heldWithoutEnd(tx, carrierAccountId);
  await ends.giveIds(tx, withoutEnd.filter(isIncluded));
  const { orders, totals } = await cash.lockAllHeld(tx, carrierAccountId);
  await lock.hold(tx, carrierAccountId);
  const open = await charges.open(tx, carrierAccountId);
  if (heldViewOf(totals, open).heldKey !== heldKey) {
    signals.heldChanged(tx, carrierAccountId);
    throw new HeldChangedError(heldViewOf(await cash.heldBy(tx, carrierAccountId), open));
  }
  return { orders: orders.filter(isIncluded).map(covered), open: Number(open.amount) };
}
