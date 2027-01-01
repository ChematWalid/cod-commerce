import type { MissingKind, TenantScope } from '@cod/shared';
import type { StockTotal } from '../inventory-totals';
import type { EntryPosition, PageWindow } from './stock-reads.port';

export interface MissingFilter {
  readonly storeIds: readonly string[];
  readonly kind: MissingKind;
}

interface Brought {
  readonly carrierAccountId: string | null;
  readonly carrierAccountName: string | null;
}

export interface MissingRow extends Brought {
  readonly id: string;
  readonly storeId: string;
  readonly productId: string;
  readonly variantId: string;
  readonly title: string;
  readonly name: string;
  readonly sku: string;
  readonly units: number;
  readonly unitCost: number | null;
  readonly since: Date;
  readonly codOrderId: string;
  readonly orderNumber: string | null;
  readonly returnId: string;
  readonly parcelId: string | null;
  readonly trackingNumber: string | null;
}

export type MissingTotal = Brought & StockTotal;

export interface MissingUnits {
  longestFirst(
    scope: TenantScope,
    filter: MissingFilter & { readonly carrierAccountId?: string },
    window: PageWindow<EntryPosition>,
  ): Promise<readonly MissingRow[]>;
  totalsOf(scope: TenantScope, filter: MissingFilter): Promise<readonly MissingTotal[]>;
}
