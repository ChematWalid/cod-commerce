import type { CarrierHeldView, CashOfOrdersView, TenantScope } from '@cod/shared';
import { cashOf, coveredAmong, type CoveredOrder, type HeldOrder, heldKeyOf } from '../../domain/collections/coverage';
import { HeldChangedError } from '../../domain/errors';
import type { CollectionEvents, CollectionSignals } from '../../domain/ports/collection-events.port';
import type { Collections } from '../../domain/ports/collections.port';
import type { HeldCash, HeldTotals, OrderWithoutEnd } from '../../domain/ports/held-cash.port';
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
  readonly isIncluded: (order: Pick<HeldOrder, 'id' | 'endedAt'>) => boolean;
}

export const cashOfOrders = (orders: readonly Pick<HeldOrder, 'amount'>[]): CashOfOrdersView => ({
  amount: String(cashOf(orders)),
  orderCount: orders.length,
});

export const heldViewOf = (
  { amount, orderCount, fingerprint }: HeldTotals,
  openCharges: bigint,
  uncollectable: readonly OrderWithoutEnd[],
): CarrierHeldView => ({
  held: String(amount),
  orderCount,
  heldKey: heldKeyOf(fingerprint, openCharges),
  openCharges: String(openCharges),
  uncollectable: cashOfOrders(uncollectable),
});

async function giveEndsTheirIds(
  { cash, ends }: CollectionPorts,
  tx: TenantScope,
  { carrierAccountId, isIncluded }: HeldAsRead,
): Promise<void> {
  for (const order of await cash.heldWithoutEnd(tx, carrierAccountId)) {
    if (isIncluded(order)) await ends.endIdOf(tx, order);
  }
}

export async function lockHeldAsRead(
  ports: CollectionPorts,
  tx: TenantScope,
  read: HeldAsRead,
): Promise<{ readonly orders: readonly CoveredOrder[]; readonly open: number }> {
  const { carriers, cash, lock, charges, signals } = ports;
  const { carrierAccountId, heldKey, isIncluded } = read;
  await requireCarrier(carriers, tx, carrierAccountId);
  await giveEndsTheirIds(ports, tx, read);
  const { orders, fingerprint } = await cash.lockAllHeld(tx, carrierAccountId);
  await lock.hold(tx, carrierAccountId);
  const open = await charges.open(tx, carrierAccountId);
  if (heldKeyOf(fingerprint, open) !== heldKey) {
    signals.heldChanged(tx, carrierAccountId);
    const now = { amount: cashOf(orders), orderCount: orders.length, fingerprint };
    throw new HeldChangedError(heldViewOf(now, open, await cash.uncollectable(tx, carrierAccountId)));
  }
  return { orders: coveredAmong(orders, isIncluded), open: Number(open) };
}
