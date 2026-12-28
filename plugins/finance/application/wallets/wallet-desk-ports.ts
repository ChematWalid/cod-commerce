import type { TenantScope } from '@cod/shared';
import { NO_MONEY } from '../../domain/constants';
import { WalletNotFoundError } from '../../domain/errors';
import type { FinanceActivityLog } from '../../domain/ports/finance-activity.port';
import type { FinanceKeys } from '../../domain/ports/keys.port';
import type { LedgerReads } from '../../domain/ports/ledger-reads.port';
import type { Ledger } from '../../domain/ports/ledger.port';
import type { WalletSignals } from '../../domain/ports/wallet-signals.port';
import type { WalletUses } from '../../domain/ports/wallet-uses.port';
import type { WalletLockMode, Wallets } from '../../domain/ports/wallets.port';
import type { Wallet } from '../../domain/wallets/wallet';

export interface WalletDeskPorts {
  readonly wallets: Wallets;
  readonly ledger: Ledger;
  readonly reads: LedgerReads;
  readonly keys: FinanceKeys;
  readonly uses: WalletUses;
  readonly activity: FinanceActivityLog;
  readonly signals: WalletSignals;
  readonly nextId: () => string;
}

export async function lockWallet(wallets: Wallets, tx: TenantScope, id: string, mode: WalletLockMode): Promise<Wallet> {
  const [wallet] = await wallets.lock(tx, [id], mode);
  if (wallet === undefined) throw new WalletNotFoundError();
  return wallet;
}

export async function balanceOf(ledger: Ledger, scope: TenantScope, walletId: string): Promise<bigint> {
  return (await ledger.balances(scope, [walletId])).get(walletId)?.balance ?? NO_MONEY;
}
