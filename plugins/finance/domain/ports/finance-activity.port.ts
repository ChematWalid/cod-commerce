import type { MovementKind } from '@cod/shared';
import type { FinanceCaller } from '../finance-caller';

export type FinanceChange =
  | MovementKind
  | 'transfer'
  | 'balance-correction'
  | 'wallet-created'
  | 'wallet-renamed'
  | 'wallet-archived'
  | 'wallet-restored'
  | 'charge-paid'
  | 'charge-corrected'
  | 'payout-owed-back-corrected'
  | 'charge-payment-undone'
  | 'collection-recorded'
  | 'collection-undone'
  | 'opening-balance-recorded'
  | 'refund-paid'
  | 'refund-payment-corrected'
  | 'refund-amount-changed'
  | 'compensation-amount-changed'
  | 'compensation-received'
  | 'compensation-given-back'
  | 'compensation-kept'
  | 'compensation-corrected'
  | 'return-fee-changed';

export interface ActivityAbout {
  readonly storeId?: string;
  readonly note?: string;
}

export interface FinanceActivityLog {
  record(caller: FinanceCaller, change: FinanceChange, changedId: string, about?: ActivityAbout): Promise<void>;
}
