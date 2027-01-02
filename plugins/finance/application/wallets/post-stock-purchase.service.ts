import { PLATFORM_CURRENCY_CODE, StoreNotFoundError, type TenantScope } from '@cod/shared';
import { StockItemNotFoundError } from '../../domain/errors';
import type { FinanceKeys } from '../../domain/ports/keys.port';
import type { Ledger } from '../../domain/ports/ledger.port';
import type { StockItems } from '../../domain/ports/stock-items.port';
import type { Stores } from '../../domain/ports/stores.port';
import type { Wallets } from '../../domain/ports/wallets.port';
import { type StockPurchase, stockKeyOf } from '../../domain/wallets/stock-purchase';

export interface StockPurchasePorts {
  readonly stores: Stores;
  readonly stockItems: StockItems;
  readonly wallets: Wallets;
  readonly ledger: Ledger;
  readonly keys: FinanceKeys;
}

export class PostStockPurchaseService {
  constructor(private readonly ports: StockPurchasePorts) {}

  async post(
    tx: TenantScope,
    { movementId, storeId, recordedAt, cost, item }: StockPurchase,
  ): Promise<'posted' | 'repeated'> {
    const { stores, stockItems, wallets, ledger, keys } = this.ports;
    const key = stockKeyOf(movementId);
    if (!(await keys.claim(tx, key)).isNew) return 'repeated';
    if (!(await stores.has(tx, storeId))) throw new StoreNotFoundError();
    if (!(await stockItems.has(tx, storeId, item))) throw new StockItemNotFoundError();
    const { id: walletId } = await wallets.ensureDefault(tx);
    const entryId = await ledger.postToOpenWallet(tx, {
      ...{ walletId, type: 'stock-purchase', amount: -cost, currency: PLATFORM_CURRENCY_CODE },
      ...{ occurredAt: recordedAt, storeId, item },
    });
    await keys.settle(tx, key, entryId);
    return 'posted';
  }
}
