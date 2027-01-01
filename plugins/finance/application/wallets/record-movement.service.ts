import type { MovementKind } from '@cod/shared';
import type { FinanceCaller } from '../../domain/finance-caller';
import { once, type Operation, type OperationRequest } from '../once';
import { lockWallet, type WalletDeskPorts } from './wallet-desk-ports';

export interface Movement {
  readonly kind: MovementKind;
  readonly walletId: string;
  readonly amount: number;
  readonly note?: string;
}

const SIGN: Readonly<Record<MovementKind, 1 | -1>> = {
  'add-cash': 1,
  spend: -1,
  'capital-add': 1,
  'capital-reduce': -1,
};

export class RecordMovementService {
  constructor(private readonly ports: WalletDeskPorts) {}

  record(
    caller: FinanceCaller,
    { kind, walletId, amount, note }: Movement,
    request: OperationRequest,
  ): Promise<Operation> {
    const { wallets, ledger, keys, activity } = this.ports;
    const { scope, actorId } = caller;
    return once(keys, scope, request, async () => {
      const { currency } = await lockWallet(wallets, scope, walletId, 'share');
      const id = await ledger.postToOpenWallet(scope, {
        walletId,
        type: kind,
        amount: SIGN[kind] * amount,
        currency,
        occurredAt: new Date(),
        actorId,
        note,
      });
      await activity.record(caller, kind, id);
      return id;
    });
  }
}
