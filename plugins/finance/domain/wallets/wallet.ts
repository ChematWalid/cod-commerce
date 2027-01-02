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

export function requireOpen(wallet: Wallet, currency: WalletCurrency): void {
  if (currency !== wallet.currency) throw new CurrencyMismatchError();
  if (wallet.archivedAt !== null) throw new WalletArchivedError({ id: wallet.id });
}

export function postable(entry: LedgerEntry, wallet: Wallet): LedgerEntry {
  if (!Number.isSafeInteger(entry.amount) || entry.amount === 0) throw new InvalidAmountError();
  requireOpen(wallet, entry.currency);
  return entry;
}

export function correctable(entry: LedgerEntry, wallet: Wallet): LedgerEntry {
  const { id, name, archivedAt } = wallet;
  if (archivedAt !== null) throw new WalletArchivedError({ id, name });
  return postable(entry, wallet);
}
