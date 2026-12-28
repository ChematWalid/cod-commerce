import type { CarrierHeldView, TenantScope } from '@cod/shared';
import { cashOf, type HeldOrder, heldKeyOf } from '../../domain/collections/coverage';
import { HeldChangedError } from '../../domain/errors';
import type { CollectionEvents, CollectionSignals } from '../../domain/ports/collection-events.port';
import type { Collections } from '../../domain/ports/collections.port';
import type { HeldCash, HeldTotals } from '../../domain/ports/held-cash.port';
import type { ParcelEnds } from '../../domain/ports/parcel-ends.port';
import type { Wallets } from '../../domain/ports/wallets.port';
import { type ChargePorts, requireCarrier } from '../charges/charge-ports';

export interface CollectionPorts extends Omit<ChargePorts, 'settings'> {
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
  readonly leftOut?: ReadonlySet<string>;
}

export const heldViewOf = ({ amount, orderCount, fingerprint }: HeldTotals, openCharges: bigint): CarrierHeldView => ({
  held: String(amount),
  orderCount,
  heldKey: heldKeyOf(fingerprint, openCharges),
  openCharges: String(openCharges),
});

async function giveEndsTheirIds(
  { cash, ends }: CollectionPorts,
  tx: TenantScope,
  { carrierAccountId, leftOut }: HeldAsRead,
): Promise<void> {
  for (const codOrderId of await cash.heldWithoutEnd(tx, carrierAccountId)) {
    if (leftOut?.has(codOrderId) !== true) await ends.endIdOf(tx, codOrderId);
  }
}

export async function lockHeldAsRead(
  ports: CollectionPorts,
  tx: TenantScope,
  read: HeldAsRead,
): Promise<{ readonly orders: readonly HeldOrder[]; readonly open: number }> {
  const { carriers, cash, lock, charges, signals } = ports;
  const { carrierAccountId, heldKey } = read;
  await requireCarrier(carriers, tx, carrierAccountId);
  await giveEndsTheirIds(ports, tx, read);
  const { orders, fingerprint } = await cash.lockAllHeld(tx, carrierAccountId);
  await lock.hold(tx, carrierAccountId);
  const open = await charges.open(tx, carrierAccountId);
  const now = heldViewOf({ amount: cashOf(orders), orderCount: orders.length, fingerprint }, open);
  if (now.heldKey !== heldKey) {
    signals.heldChanged(tx, carrierAccountId);
    throw new HeldChangedError(now);
  }
  return { orders, open: Number(open) };
}
