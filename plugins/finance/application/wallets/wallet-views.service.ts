import type { TenantScope, WalletsView, WalletView } from '@cod/shared';
import { NO_MONEY } from '../../domain/constants';
import { WalletNotFoundError } from '../../domain/errors';
import { totalsByCurrency } from '../../domain/wallets/totals';
import type { Wallet } from '../../domain/wallets/wallet';
import type { WalletDeskPorts } from './wallet-desk-ports';

const nameOf = ({ id, name, currency, isDefault }: Wallet): WalletView => ({ id, name, currency, isDefault });

const withBalance = (wallet: Wallet, balances: ReadonlyMap<string, bigint>): WalletView => ({
  ...nameOf(wallet),
  isArchived: wallet.archivedAt !== null,
  balance: String(balances.get(wallet.id) ?? NO_MONEY),
});

export class WalletViews {
  constructor(private readonly ports: WalletDeskPorts) {}

  async all(tx: TenantScope, seesBalances: boolean): Promise<WalletsView> {
    const { wallets, ledger, reads } = this.ports;
    await wallets.ensureDefault(tx);
    const all = await wallets.all(tx);
    if (!seesBalances) return { wallets: all.filter(({ archivedAt }) => archivedAt === null).map(nameOf) };
    const balances = await ledger.balances(tx);
    const capital = totalsByCurrency(await reads.flows(tx, { types: ['capital-add', 'capital-reduce'] }), all);
    return {
      wallets: all.map((wallet) => withBalance(wallet, balances)),
      capital: capital.map((total) => ({ currency: total.currency, amount: String(total.in - total.out) })),
    };
  }

  async one(tx: TenantScope, id: string, seesBalances: boolean): Promise<WalletView> {
    const wallet = (await this.ports.wallets.all(tx)).find((known) => known.id === id);
    if (wallet === undefined) throw new WalletNotFoundError();
    return seesBalances ? withBalance(wallet, await this.ports.ledger.balances(tx, [id])) : nameOf(wallet);
  }
}
