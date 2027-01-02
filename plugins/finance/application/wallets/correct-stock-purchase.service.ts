import { PLATFORM_CURRENCY_CODE, type TenantScope } from '@cod/shared';
import { StockPurchaseNotPostedError } from '../../domain/errors';
import { type StockPurchaseCorrection, stockKeyOf } from '../../domain/wallets/stock-purchase';
import type { StockPurchasePorts } from './post-stock-purchase.service';

export class CorrectStockPurchaseService {
  constructor(private readonly ports: Pick<StockPurchasePorts, 'ledger' | 'keys'>) {}

  async post(
    tx: TenantScope,
    { movementId, entryId, entryRecordedAt, storeId, recordedAt, amount, item }: StockPurchaseCorrection,
  ): Promise<'posted' | 'repeated'> {
    const { ledger, keys } = this.ports;
    const key = stockKeyOf(movementId);
    if (!(await keys.claim(tx, key)).isNew) return 'repeated';
    const groupId = await keys.resultOf(tx, stockKeyOf(entryId));
    if (groupId === null) throw new StockPurchaseNotPostedError();
    const walletId = await ledger.walletOfEntry(tx, groupId, entryRecordedAt);
    const correctionId = await ledger.postCorrection(tx, {
      ...{ walletId, type: 'stock-purchase-correction', amount, currency: PLATFORM_CURRENCY_CODE },
      ...{ occurredAt: recordedAt, storeId, groupId, item },
    });
    await keys.settle(tx, key, correctionId);
    return 'posted';
  }
}
