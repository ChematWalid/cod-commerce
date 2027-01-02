import { BUSINESS_TIME_ZONE, dayOf, dayStartIn, type TenantScope } from '@cod/shared';
import { openingAmounts } from '../../domain/collections/amounts';
import { OpeningBalanceAfterMoneyError, OpeningBalanceRecordedError } from '../../domain/collections/opening-errors';
import { FinanceInputInvalidError } from '../../domain/errors';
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

export function requireDayReached(endedBefore: Date): void {
  if (endedBefore > startOfToday()) throw new FinanceInputInvalidError();
}

export async function requireNoMoneyYet(
  { collections, charges }: Pick<CollectionPorts, 'collections' | 'charges'>,
  scope: TenantScope,
  carrierAccountId: string,
): Promise<void> {
  const isMoneyRecorded =
    (await collections.hasPayout(scope, carrierAccountId)) || (await charges.hasPaidInCash(scope, carrierAccountId));
  if (isMoneyRecorded) throw new OpeningBalanceAfterMoneyError();
}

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
    requireDayReached(endedBefore);
    const { orders, open } = await lockHeldAsRead(this.ports, scope, opening);
    if (await collections.hasOpeningBalance(scope, carrierAccountId)) throw new OpeningBalanceRecordedError();
    await requireNoMoneyYet(this.ports, scope, carrierAccountId);
    const onDay = await entries.onDay(scope, carrierAccountId, endedBefore);
    return saveCollection(this.ports, caller, {
      ...{ carrierAccountId, walletId: null, orders, isOpeningBalance: true, note },
      ...openingAmounts(orders, open, onDay),
      ...{ lines: [], unpaidOrderIds: new Set<string>() },
    });
  }
}
