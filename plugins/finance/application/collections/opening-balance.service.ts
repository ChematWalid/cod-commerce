import { BUSINESS_TIME_ZONE, dayOf, dayStartIn } from '@cod/shared';
import { cashOf } from '../../domain/collections/coverage';
import { chargesOfOpening } from '../../domain/collections/settled-charges';
import { FinanceInputInvalidError, OpeningBalanceRecordedError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import { once, type Operation, type OperationRequest } from '../once';
import { type CollectionPorts, lockHeldAsRead } from './collection-ports';
import { saveCollection } from './save-collection';

export interface OpeningBalance {
  readonly carrierAccountId: string;
  readonly heldKey: string;
  readonly endedBefore: Date;
  readonly leaveOutOrderIds?: readonly string[];
  readonly note: string;
}

const startOfToday = (): Date => dayStartIn(dayOf(new Date(), BUSINESS_TIME_ZONE), BUSINESS_TIME_ZONE);

export class OpeningBalanceService {
  constructor(private readonly ports: CollectionPorts) {}

  record(caller: FinanceCaller, opening: OpeningBalance, request: OperationRequest): Promise<Operation> {
    const { keys, signals } = this.ports;
    const { scope } = caller;
    return signals.traced(scope, 'opening-balance', () =>
      once(keys, scope, request, () => this.saved(caller, opening)),
    );
  }

  private async saved(caller: FinanceCaller, opening: OpeningBalance): Promise<string> {
    const { scope } = caller;
    const { carrierAccountId, endedBefore, note } = opening;
    const { collections, charges: entries } = this.ports;
    if (endedBefore > startOfToday()) throw new FinanceInputInvalidError();
    const { orders, open } = await lockHeldAsRead(this.ports, scope, opening);
    if (await collections.hasOpeningBalance(scope, carrierAccountId)) throw new OpeningBalanceRecordedError();
    const onDay = await entries.onDay(scope, carrierAccountId, endedBefore);
    const [coveredAmount, charges] = [cashOf(orders), chargesOfOpening(onDay, open)];
    const settled = coveredAmount - charges;
    return saveCollection(this.ports, caller, {
      ...{ carrierAccountId, walletId: null, orders, isOpeningBalance: true, note },
      ...{ coveredAmount, charges, expectedAmount: settled, receivedAmount: settled, difference: 0 },
      ...{ lines: [], unpaidOrderIds: new Set<string>() },
    });
  }
}
