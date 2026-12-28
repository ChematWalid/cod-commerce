import { ParcelRepository } from '@cod/plugin-carriers';
import { CodOrderCashReader, CodOrderLocks, CodOrderPayoutWriter, heldFingerprintOf } from '@cod/plugin-order-intake';
import type { PayoutState, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type {
  CarrierHeld,
  DisputedOrder,
  HeldCash,
  HeldPage,
  HeldTotals,
  HeldWindow,
  LockedHeld,
  OrderWithoutEnd,
} from '../../domain/ports/held-cash.port';

@Injectable()
export class HeldCashAdapter implements HeldCash {
  constructor(
    private readonly reader: CodOrderCashReader,
    private readonly writer: CodOrderPayoutWriter,
    private readonly locks: CodOrderLocks,
    private readonly parcels: ParcelRepository,
  ) {}

  heldByCarrier(scope: TenantScope): Promise<readonly CarrierHeld[]> {
    return this.reader.heldByCarrier(scope);
  }

  heldBy(scope: TenantScope, carrierAccountId: string, endedBefore?: Date): Promise<HeldTotals> {
    return this.reader.heldBy(scope, carrierAccountId, endedBefore);
  }

  heldOrders(scope: TenantScope, carrierAccountId: string, window: HeldWindow): Promise<HeldPage> {
    return this.reader.heldOrders(scope, carrierAccountId, window);
  }

  async disputed(scope: TenantScope, carrierAccountId?: string): Promise<readonly DisputedOrder[]> {
    return this.reader.disputedAmong(scope, await this.parcels.disputedOrders(scope, carrierAccountId));
  }

  heldWithoutEnd(scope: TenantScope, carrierAccountId: string): Promise<readonly OrderWithoutEnd[]> {
    return this.reader.heldWithoutEnd(scope, carrierAccountId);
  }

  async uncollectable(scope: TenantScope, carrierAccountId?: string): Promise<readonly OrderWithoutEnd[]> {
    const orders = await this.reader.heldWithoutEnd(scope, carrierAccountId);
    const ended = new Set(
      await this.parcels.endedOrders(
        scope,
        orders.map(({ id }) => id),
      ),
    );
    return orders.filter(({ id }) => !ended.has(id));
  }

  async lockAllHeld(tx: TenantScope, carrierAccountId: string): Promise<LockedHeld> {
    const orders = await this.writer.lockAllHeldByIdAscending(tx, carrierAccountId);
    return { orders, fingerprint: heldFingerprintOf(orders) };
  }

  lockOrders(tx: TenantScope, codOrderIds: readonly string[]): Promise<void> {
    return this.locks.byIdAscending(tx, codOrderIds);
  }

  mark(tx: TenantScope, codOrderIds: readonly string[], state: PayoutState | null): Promise<void> {
    return this.writer.mark(tx, codOrderIds, state);
  }
}
