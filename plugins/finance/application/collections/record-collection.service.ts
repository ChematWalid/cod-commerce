import { payoutAmounts } from '../../domain/collections/amounts';
import { type DifferenceLine, explained } from '../../domain/collections/difference';
import type { FinanceCaller } from '../../domain/finance-caller';
import { requireNotInFuture } from '../dues/due-entry';
import { once, type Operation, type OperationRequest } from '../once';
import { type CollectionPorts, lockHeldAsRead } from './collection-ports';
import { saveCollection } from './save-collection';

export interface Payout {
  readonly carrierAccountId: string;
  readonly walletId: string | null;
  readonly heldKey: string;
  readonly amount?: number;
  readonly charges?: number;
  readonly leaveOutOrderIds?: readonly string[];
  readonly differences?: readonly DifferenceLine[];
  readonly occurredAt?: Date;
  readonly note?: string;
}

export class RecordCollectionService {
  constructor(private readonly ports: CollectionPorts) {}

  record(caller: FinanceCaller, payout: Payout, request: OperationRequest): Promise<Operation> {
    const { keys, signals } = this.ports;
    const { scope } = caller;
    return signals.traced(scope, 'record', () => once(keys, scope, request, () => this.saved(caller, payout)));
  }

  private async saved(caller: FinanceCaller, payout: Payout): Promise<string> {
    const { carrierAccountId, walletId, differences = [], occurredAt, note } = payout;
    if (occurredAt !== undefined) requireNotInFuture(occurredAt);
    const { orders, open } = await lockHeldAsRead(this.ports, caller.scope, payout);
    const amounts = payoutAmounts(orders, open, payout);
    return saveCollection(this.ports, caller, {
      ...{ carrierAccountId, walletId, orders, isOpeningBalance: false, occurredAt, note },
      ...amounts,
      ...explained(differences, amounts.difference, orders),
    });
  }
}
