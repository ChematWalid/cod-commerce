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
}

export interface HeldWindow {
  readonly endedBefore?: Date;
  readonly afterId?: string;
  readonly limit: number;
}

export interface HeldPage {
  readonly orders: readonly HeldOrder[];
  readonly nextAfterId: string | null;
}

export interface LockedHeld {
  readonly orders: readonly HeldOrder[];
  readonly fingerprint: string;
}

export type DisputedOrder = Pick<HeldOrder, 'id' | 'amount'> & { readonly carrierAccountId: string };

export type OrderWithoutEnd = Pick<HeldOrder, 'id' | 'orderNumber' | 'amount' | 'endedAt'> & {
  readonly carrierAccountId: string;
};

export interface HeldCash {
  heldByCarrier(scope: TenantScope): Promise<readonly CarrierHeld[]>;
  heldBy(scope: TenantScope, carrierAccountId: string, endedBefore?: Date): Promise<HeldTotals>;
  heldOrders(scope: TenantScope, carrierAccountId: string, window: HeldWindow): Promise<HeldPage>;
  disputed(scope: TenantScope, carrierAccountId?: string): Promise<readonly DisputedOrder[]>;
  heldWithoutEnd(scope: TenantScope, carrierAccountId: string): Promise<readonly OrderWithoutEnd[]>;
  uncollectable(scope: TenantScope, carrierAccountId?: string): Promise<readonly OrderWithoutEnd[]>;
  lockAllHeld(tx: TenantScope, carrierAccountId: string): Promise<LockedHeld>;
  lockOrders(tx: TenantScope, codOrderIds: readonly string[]): Promise<void>;
  mark(tx: TenantScope, codOrderIds: readonly string[], state: PayoutState | null): Promise<void>;
}
