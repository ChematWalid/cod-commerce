import { CurrencyMismatchError, SameWalletError, WalletNotFoundError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import { once, type Operation, type OperationRequest } from '../once';
import type { WalletDeskPorts } from './wallet-desk-ports';

export interface Transfer {
  readonly fromWalletId: string;
  readonly toWalletId: string;
  readonly amount: number;
  readonly note?: string;
}

export class MoveMoneyService {
  constructor(private readonly ports: WalletDeskPorts) {}

  async move(
    caller: FinanceCaller,
    { fromWalletId, toWalletId, amount, note }: Transfer,
    request: OperationRequest,
  ): Promise<Operation> {
    if (fromWalletId === toWalletId) throw new SameWalletError();
    const { wallets, ledger, keys, activity, nextId } = this.ports;
    const { scope, actorId } = caller;
    return once(keys, scope, request, async () => {
      const [first, second] = await wallets.lock(scope, [fromWalletId, toWalletId], 'share');
      if (first === undefined || second === undefined) throw new WalletNotFoundError();
      if (first.currency !== second.currency) throw new CurrencyMismatchError();
      const groupId = nextId();
      const shared = { currency: first.currency, occurredAt: new Date(), groupId, actorId, note };
      await ledger.postToOpenWallet(scope, {
        ...shared,
        walletId: fromWalletId,
        type: 'transfer-out',
        amount: -amount,
      });
      await ledger.postToOpenWallet(scope, { ...shared, walletId: toWalletId, type: 'transfer-in', amount });
      await activity.record(caller, 'transfer', groupId);
      return groupId;
    });
  }
}
