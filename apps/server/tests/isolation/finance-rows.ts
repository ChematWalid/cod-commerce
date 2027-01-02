export interface FinanceRows {
  readonly businessId: string;
  readonly storeId: string;
  readonly walletId: string;
  readonly walletName: string;
  readonly otherWalletId: string;
  readonly carrierId: string;
  readonly feeId: string;
  readonly paymentId: string;
  readonly collectionId: string;
  readonly refundId: string;
  readonly compensationId: string;
  readonly storeId: string;
  readonly expenseId: string;
  readonly expenseEntryId: string;
  readonly salaryEntryId: string;
  readonly adSpendId: string;
  readonly productId: string;
}

export const UNKNOWN_FINANCE_ROWS: FinanceRows = {
  businessId: '9007199254740901',
  storeId: '9007199254740919',
  walletId: '9007199254740903',
  walletName: 'no such wallet',
  otherWalletId: '9007199254740905',
  carrierId: '9007199254740907',
  feeId: '9007199254740909',
  paymentId: '9007199254740911',
  collectionId: '9007199254740913',
  refundId: '9007199254740915',
  compensationId: '9007199254740917',
  storeId: '9007199254740919',
  expenseId: '9007199254740921',
  expenseEntryId: '9007199254740923',
  salaryEntryId: '9007199254740927',
  adSpendId: '9007199254740925',
  productId: '2147483601',
};
