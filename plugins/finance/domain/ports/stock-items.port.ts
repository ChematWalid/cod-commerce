import type { TenantScope } from '@cod/shared';
import type { LedgerItem } from '../wallets/ledger-types';

export interface StockItems {
  has(scope: TenantScope, storeId: string, item: Pick<LedgerItem, 'itemType' | 'itemId'>): Promise<boolean>;
}
