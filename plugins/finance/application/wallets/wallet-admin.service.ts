import type { TenantScope, WalletCurrency } from '@cod/shared';
import { NO_MONEY, WALLETS_MAX } from '../../domain/constants';
import { WalletInUseError, WalletIsDefaultError, WalletNotEmptyError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import type { Wallet } from '../../domain/wallets/wallet';
import { WalletLimitReachedError } from '../../domain/wallets/wallet-limit-error';
import { once, type Operation, type OperationRequest } from '../once';
import { balanceOf, lockWallet, type WalletDeskPorts } from './wallet-desk-ports';

export interface NewWallet {
  readonly name: string;
  readonly currency: WalletCurrency;
}

export interface WalletChange {
  readonly name?: string;
  readonly archived?: boolean;
}

export class WalletAdminService {
  constructor(private readonly ports: WalletDeskPorts) {}

  create(caller: FinanceCaller, { name, currency }: NewWallet, request: OperationRequest): Promise<Operation> {
    const { wallets, keys, activity } = this.ports;
    return once(keys, caller.scope, request, async () => {
      await this.requirePlace(caller.scope);
      const id = await wallets.insert(caller.scope, { name, currency });
      await activity.record(caller, 'wallet-created', id);
      return id;
    });
  }

  change(caller: FinanceCaller, id: string, change: WalletChange, request: OperationRequest): Promise<Operation> {
    return once(this.ports.keys, caller.scope, request, async () => {
      const wallet = await lockWallet(this.ports.wallets, caller.scope, id, 'update');
      const isArchived = wallet.archivedAt !== null;
      if (change.name !== undefined && change.name !== wallet.name) await this.rename(caller, id, change.name);
      if (change.archived === true && !isArchived) await this.archive(caller, wallet);
      if (change.archived === false && isArchived) await this.restore(caller, id);
      return id;
    });
  }

  private async requirePlace(scope: TenantScope): Promise<void> {
    const { wallets } = this.ports;
    const { id } = await wallets.ensureDefault(scope);
    await lockWallet(wallets, scope, id, 'update');
    if ((await wallets.all(scope)).length >= WALLETS_MAX) throw new WalletLimitReachedError();
  }

  private async rename(caller: FinanceCaller, id: string, name: string): Promise<void> {
    await this.ports.wallets.change(caller.scope, id, { name });
    await this.ports.activity.record(caller, 'wallet-renamed', id);
  }

  private async archive(caller: FinanceCaller, { id, isDefault }: Wallet): Promise<void> {
    const { wallets, ledger, uses, activity } = this.ports;
    if (isDefault) throw new WalletIsDefaultError();
    if (await uses.isInUse(caller.scope, id)) throw new WalletInUseError();
    if ((await balanceOf(ledger, caller.scope, id)) !== NO_MONEY) throw new WalletNotEmptyError();
    await wallets.change(caller.scope, id, { archivedAt: new Date() });
    await activity.record(caller, 'wallet-archived', id);
  }

  private async restore(caller: FinanceCaller, id: string): Promise<void> {
    await this.ports.wallets.change(caller.scope, id, { archivedAt: null });
    await this.ports.activity.record(caller, 'wallet-restored', id);
  }
}
