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
  | 'charge-payment-undone'
  | 'return-fee-changed';

export interface FinanceActivityLog {
  record(caller: FinanceCaller, change: FinanceChange, changedId: string): Promise<void>;
}
