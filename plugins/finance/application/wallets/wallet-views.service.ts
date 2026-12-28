import type { TenantScope, WalletsView, WalletView } from '@cod/shared';
import { NO_MONEY } from '../../domain/constants';
import { WalletNotFoundError } from '../../domain/errors';
import { capitalByCurrency, type WalletSums } from '../../domain/wallets/totals';
import type { Wallet } from '../../domain/wallets/wallet';
import type { WalletDeskPorts } from './wallet-desk-ports';

const nameOf = ({ id, name, currency, isDefault }: Wallet): WalletView => ({ id, name, currency, isDefault });

const withBalance = (wallet: Wallet, balances: ReadonlyMap<string, WalletSums>): WalletView => ({
  ...nameOf(wallet),
  isArchived: wallet.archivedAt !== null,
  balance: String(balances.get(wallet.id)?.balance ?? NO_MONEY),
});

export class WalletViews {
  constructor(private readonly ports: WalletDeskPorts) {}

  async all(tx: TenantScope, seesBalances: boolean): Promise<WalletsView> {
    const { wallets, ledger } = this.ports;
    await wallets.ensureDefault(tx);
    if (!seesBalances) {
      return { wallets: (await wallets.all(tx)).filter(({ archivedAt }) => archivedAt === null).map(nameOf) };
    }
    const balances = await ledger.balances(tx);
    const all = await wallets.all(tx);
    return {
      wallets: all.map((wallet) => withBalance(wallet, balances)),
      capital: capitalByCurrency([...balances.values()], all).map(({ currency, amount }) => ({
        currency,
        amount: String(amount),
      })),
    };
  }

  async one(tx: TenantScope, id: string, seesBalances: boolean): Promise<WalletView> {
    const wallet = (await this.ports.wallets.all(tx)).find((known) => known.id === id);
    if (wallet === undefined) throw new WalletNotFoundError();
    return seesBalances ? withBalance(wallet, await this.ports.ledger.balances(tx, [id])) : nameOf(wallet);
  }
}
