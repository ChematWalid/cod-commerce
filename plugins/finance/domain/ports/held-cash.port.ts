import type { PayoutState, TenantScope } from '@cod/shared';
import type { HeldOrder } from '../collections/coverage';

export interface HeldTotals {
  readonly amount: number;
  readonly orderCount: number;
  readonly fingerprint: string;
}

export interface CarrierHeld extends HeldTotals {
  readonly carrierAccountId: string;
  readonly oldestAt: Date;
  readonly disputed: Pick<HeldTotals, 'amount' | 'orderCount'>;
}

export interface HeldWindow {
  readonly endedBefore?: Date;
  readonly afterId?: string;
  readonly limit: number;
}

export interface HeldPage {
  readonly orders: readonly (HeldOrder & { readonly isDisputed: boolean })[];
  readonly nextAfterId: string | null;
}

export interface LockedHeld {
  readonly orders: readonly HeldOrder[];
  readonly totals: HeldTotals;
}

export type RoadCash = Pick<HeldTotals, 'amount' | 'orderCount'>;

export type OrderWithoutEnd = Pick<HeldOrder, 'id' | 'orderNumber' | 'endedAt'>;

export interface HeldCash {
  heldByCarrier(scope: TenantScope): Promise<readonly CarrierHeld[]>;
  heldBy(scope: TenantScope, carrierAccountId: string, endedBefore?: Date): Promise<HeldTotals>;
  allHeld(scope: TenantScope, carrierAccountId: string): Promise<readonly HeldOrder[]>;
  heldOrders(scope: TenantScope, carrierAccountId: string, window: HeldWindow): Promise<HeldPage>;
  heldWithoutEnd(scope: TenantScope, carrierAccountId: string): Promise<readonly OrderWithoutEnd[]>;
  onTheRoad(scope: TenantScope): Promise<RoadCash>;
  lockAllHeld(tx: TenantScope, carrierAccountId: string): Promise<LockedHeld>;
  lockOrders(tx: TenantScope, codOrderIds: readonly string[]): Promise<void>;
  mark(tx: TenantScope, codOrderIds: readonly string[], state: PayoutState | null): Promise<void>;
}
