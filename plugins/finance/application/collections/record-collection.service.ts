import type { CollectionDifferenceView, CollectionPreviewView, TenantScope } from '@cod/shared';
import type { CollectionAmounts } from '../../domain/collections/collection';
import { cashOf, type CoveredOrder } from '../../domain/collections/coverage';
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

export interface PayoutDraft extends Omit<Payout, 'walletId' | 'note' | 'differences'> {
  readonly differences?: readonly CollectionDifferenceView[];
  readonly unpaidOrderIds?: readonly string[];
}

interface WorkedOut {
  readonly orders: readonly CoveredOrder[];
  readonly amounts: CollectionAmounts;
}

export class RecordCollectionService {
  constructor(private readonly ports: CollectionPorts) {}

  record(caller: FinanceCaller, payout: Payout, request: OperationRequest): Promise<Operation> {
    const { keys, signals } = this.ports;
    return signals.traced('record', () => once(keys, caller.scope, request, () => this.saved(caller, payout)));
  }

  async preview(scope: TenantScope, payout: PayoutDraft): Promise<CollectionPreviewView> {
    const { differences = [], unpaidOrderIds } = payout;
    const { orders, amounts } = await this.workedOut(scope, payout);
    const unpaid = new Set(unpaidOrderIds);
    const unpaidAmount = cashOf(orders.filter(({ id }) => unpaid.has(id)));
    const unexplained = amounts.difference + unpaidAmount - cashOf(differences);
    return { ...amounts, orderCount: orders.length, unpaidAmount, unexplained };
  }

  private async saved(caller: FinanceCaller, payout: Payout): Promise<string> {
    const { carrierAccountId, walletId, differences = [], note } = payout;
    const { orders, amounts } = await this.workedOut(caller.scope, payout);
    return saveCollection(this.ports, caller, {
      ...{ carrierAccountId, walletId, orders, isOpeningBalance: false, note },
      ...amounts,
      ...explained(differences, amounts.difference, orders),
    });
  }

  private async workedOut(
    scope: TenantScope,
    payout: Omit<PayoutDraft, 'differences' | 'unpaidOrderIds'>,
  ): Promise<WorkedOut> {
    const { carrierAccountId, heldKey, leaveOutOrderIds, amount } = payout;
    const { orders, open } = await lockHeldAsRead(this.ports, scope, { carrierAccountId, heldKey, leaveOutOrderIds });
    const coveredAmount = cashOf(orders);
    const charges = chargesTaken({ open, covered: coveredAmount, asked: payout.charges });
    const expectedAmount = coveredAmount - charges;
    const receivedAmount = amount ?? expectedAmount;
    const difference = receivedAmount - expectedAmount;
    return { orders, amounts: { coveredAmount, charges, expectedAmount, receivedAmount, difference } };
  }
}
