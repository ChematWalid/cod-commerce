import { BalanceChangedError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import { onceOrNothing, type Operation, type OperationRequest } from '../once';
import { balanceOf, lockWallet, type WalletDeskPorts } from './wallet-desk-ports';

export interface CountedBalance {
  readonly walletId: string;
  readonly actual: number;
  readonly seen: string;
  readonly note: string;
}

export class SetBalanceService {
  constructor(private readonly ports: WalletDeskPorts) {}

  set(
    caller: FinanceCaller,
    { walletId, actual, seen, note }: CountedBalance,
    request: OperationRequest,
  ): Promise<Operation | null> {
    const { wallets, ledger, keys, activity } = this.ports;
    const { scope, actorId } = caller;
    return onceOrNothing(keys, scope, request, async () => {
      const { currency } = await lockWallet(wallets, scope, walletId, 'update');
      const balance = await balanceOf(ledger, scope, walletId);
      if (BigInt(seen) !== balance) throw new BalanceChangedError({ id: walletId, balance: String(balance) });
      const amount = Number(BigInt(actual) - balance);
      if (amount === 0) return null;
      const id = await ledger.postToOpenWallet(scope, {
        walletId,
        type: 'balance-correction',
        amount,
        currency,
        occurredAt: new Date(),
        actorId,
        note,
      });
      await activity.record(caller, 'balance-correction', id);
      return id;
    });
  }
}
