import { ParcelRepository } from '@cod/plugin-carriers';
import {
  CodOrderCashReader,
  CodOrderLocks,
  CodOrderPayoutWriter,
  type HeldTotalsWindow,
} from '@cod/plugin-order-intake';
import type { PayoutState, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { HeldOrder } from '../../domain/collections/coverage';
import type {
  CarrierHeld,
  HeldCash,
  HeldPage,
  HeldTotals,
  HeldWindow,
  LockedHeld,
  OrderWithoutEnd,
  RoadCash,
} from '../../domain/ports/held-cash.port';

@Injectable()
export class HeldCashAdapter implements HeldCash {
  constructor(
    private readonly reader: CodOrderCashReader,
    private readonly writer: CodOrderPayoutWriter,
    private readonly locks: CodOrderLocks,
    private readonly parcels: ParcelRepository,
  ) {}

  async heldByCarrier(scope: TenantScope): Promise<readonly CarrierHeld[]> {
    return this.reader.heldByCarrier(scope, await this.parcels.disputedOrders(scope));
  }

  heldBy(scope: TenantScope, carrierAccountId: string, endedBefore?: Date): Promise<HeldTotals> {
    return this.totalsOf(scope, carrierAccountId, { endedBefore });
  }

  allHeld(scope: TenantScope, carrierAccountId: string): Promise<readonly HeldOrder[]> {
    return this.reader.allHeld(scope, carrierAccountId);
  }

  async heldOrders(scope: TenantScope, carrierAccountId: string, window: HeldWindow): Promise<HeldPage> {
    const disputedIds = await this.parcels.disputedOrders(scope, carrierAccountId);
    return this.reader.heldOrders(scope, carrierAccountId, { ...window, disputedIds });
  }

  heldWithoutEnd(scope: TenantScope, carrierAccountId: string): Promise<readonly OrderWithoutEnd[]> {
    return this.reader.heldWithoutEnd(scope, carrierAccountId);
  }

  onTheRoad(scope: TenantScope): Promise<RoadCash> {
    return this.reader.onTheRoad(scope);
  }

  async lockAllHeld(tx: TenantScope, carrierAccountId: string): Promise<LockedHeld> {
    const orders = await this.writer.lockAllHeldByIdAscending(tx, carrierAccountId);
    const amongIds = orders.map(({ id }) => id);
    return { orders, totals: await this.totalsOf(tx, carrierAccountId, { amongIds }) };
  }

  lockOrders(tx: TenantScope, codOrderIds: readonly string[]): Promise<void> {
    return this.locks.byIdAscending(tx, codOrderIds);
  }

  mark(tx: TenantScope, codOrderIds: readonly string[], state: PayoutState | null): Promise<void> {
    return this.writer.mark(tx, codOrderIds, state);
  }

  private async totalsOf(
    scope: TenantScope,
    carrierAccountId: string,
    window: Omit<HeldTotalsWindow, 'disputedIds'>,
  ): Promise<HeldTotals> {
    const disputedIds = await this.parcels.disputedOrders(scope, carrierAccountId);
    return this.reader.heldBy(scope, carrierAccountId, { ...window, disputedIds });
  }
}
