import { cashOf, coveredAmong } from '../../domain/collections/coverage';
import { type DifferenceLine, explained } from '../../domain/collections/difference';
import { chargesTaken } from '../../domain/collections/settled-charges';
import type { FinanceCaller } from '../../domain/finance-caller';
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
  readonly note?: string;
}

export class RecordCollectionService {
  constructor(private readonly ports: CollectionPorts) {}

  record(caller: FinanceCaller, payout: Payout, request: OperationRequest): Promise<Operation> {
    const { keys, signals } = this.ports;
    return signals.traced('record', () => once(keys, caller.scope, request, () => this.saved(caller, payout)));
  }

  private async saved(caller: FinanceCaller, payout: Payout): Promise<string> {
    const { carrierAccountId, walletId, heldKey, amount, differences = [], note } = payout;
    const leftOut = new Set(payout.leaveOutOrderIds);
    const held = await lockHeldAsRead(this.ports, caller.scope, { carrierAccountId, heldKey, leftOut });
    const orders = coveredAmong(held.orders, ({ id }) => !leftOut.has(id));
    const coveredAmount = cashOf(orders);
    const charges = chargesTaken({ open: held.open, covered: coveredAmount, asked: payout.charges });
    const expectedAmount = coveredAmount - charges;
    const receivedAmount = amount ?? expectedAmount;
    const difference = receivedAmount - expectedAmount;
    return saveCollection(this.ports, caller, {
      ...{ carrierAccountId, walletId, orders, isOpeningBalance: false, note },
      ...{ coveredAmount, charges, expectedAmount, receivedAmount, difference },
      ...explained(differences, difference, orders),
    });
  }
}
