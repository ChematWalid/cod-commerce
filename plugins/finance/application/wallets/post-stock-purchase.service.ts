import { PLATFORM_CURRENCY_CODE, type TenantScope } from '@cod/shared';
import type { FinanceKeys } from '../../domain/ports/keys.port';
import type { Ledger } from '../../domain/ports/ledger.port';
import type { Wallets } from '../../domain/ports/wallets.port';
import type { StockPurchase } from '../../domain/wallets/stock-purchase';

export interface StockPurchasePorts {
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
    const { wallets, ledger, keys } = this.ports;
    const key = `stock:${movementId}`;
    if (!(await keys.claim(tx, key)).isNew) return 'repeated';
    const { id: walletId } = await wallets.ensureDefault(tx);
    const entryId = await ledger.postToOpenWallet(tx, {
      ...{ walletId, type: 'stock-purchase', amount: -cost, currency: PLATFORM_CURRENCY_CODE },
      ...{ occurredAt: recordedAt, storeId, item },
    });
    await keys.settle(tx, key, entryId);
    return 'posted';
  }
}
