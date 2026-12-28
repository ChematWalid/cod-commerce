import { cashOf } from '../../domain/collections/coverage';
import { chargesBefore } from '../../domain/collections/settled-charges';
import { OpeningBalanceRecordedError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import { once, type Operation, type OperationRequest } from '../once';
import { type CollectionPorts, lockHeldAsRead } from './collection-ports';
import { saveCollection } from './save-collection';

export interface OpeningBalance {
  readonly carrierAccountId: string;
  readonly heldKey: string;
  readonly endedBefore: Date;
  readonly note: string;
}

export class OpeningBalanceService {
  constructor(private readonly ports: CollectionPorts) {}

  record(caller: FinanceCaller, opening: OpeningBalance, request: OperationRequest): Promise<Operation> {
    const { keys, signals } = this.ports;
    return signals.traced('openingBalance', () => once(keys, caller.scope, request, () => this.saved(caller, opening)));
  }

  private async saved(
    caller: FinanceCaller,
    { carrierAccountId, heldKey, endedBefore, note }: OpeningBalance,
  ): Promise<string> {
    const { scope } = caller;
    const { collections, charges: entries } = this.ports;
    const isIncluded = ({ endedAt }: { endedAt: Date }) => endedAt < endedBefore;
    const { orders, open } = await lockHeldAsRead(this.ports, scope, { carrierAccountId, heldKey, isIncluded });
    if (await collections.hasOpeningBalance(scope, carrierAccountId)) throw new OpeningBalanceRecordedError();
    const madeBefore = Number(await entries.openBefore(scope, carrierAccountId, endedBefore));
    const [coveredAmount, charges] = [cashOf(orders), chargesBefore(madeBefore, open)];
    const settled = coveredAmount - charges;
    return saveCollection(this.ports, caller, {
      ...{ carrierAccountId, walletId: null, orders, isOpeningBalance: true, note },
      ...{ coveredAmount, charges, expectedAmount: settled, receivedAmount: settled, difference: 0 },
      ...{ lines: [], unpaidOrderIds: new Set<string>() },
    });
  }
}
