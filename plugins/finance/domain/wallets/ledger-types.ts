import type { LedgerType, StockMovementRecordedPayload, WalletCurrency } from '@cod/shared';

export const CAPITAL_TYPES = ['capital-add', 'capital-reduce'] as const satisfies readonly LedgerType[];

export const SALARY_TYPES = ['salary', 'salary-correction'] as const satisfies readonly LedgerType[];

export const isSalaryType = (type: LedgerType): boolean => SALARY_TYPES.some((one) => one === type);

export interface LedgerItem extends Pick<StockMovementRecordedPayload, 'itemType' | 'itemId' | 'itemName'> {
  readonly quantity: number;
}

export interface LedgerEntry {
  readonly walletId: string;
  readonly type: LedgerType;
  readonly amount: number;
  readonly currency: WalletCurrency;
  readonly occurredAt: Date;
  readonly storeId?: string;
  readonly groupId?: string;
  readonly codOrderId?: string;
  readonly parcelId?: string;
  readonly carrierAccountId?: string;
  readonly item?: LedgerItem;
  readonly actorId?: number;
  readonly note?: string;
}
