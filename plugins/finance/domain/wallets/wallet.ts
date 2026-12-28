import type { WalletCurrency } from '@cod/shared';
import { CurrencyMismatchError, InvalidAmountError, WalletArchivedError } from '../errors';
import type { LedgerEntry } from './ledger-types';

export interface Wallet {
  readonly id: string;
  readonly name: string | null;
  readonly currency: WalletCurrency;
  readonly isDefault: boolean;
  readonly archivedAt: Date | null;
}

export function postable(entry: LedgerEntry, wallet: Wallet): LedgerEntry {
  if (!Number.isSafeInteger(entry.amount) || entry.amount === 0) throw new InvalidAmountError();
  if (entry.currency !== wallet.currency) throw new CurrencyMismatchError();
  if (wallet.archivedAt !== null) throw new WalletArchivedError();
  return entry;
}
