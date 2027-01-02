import { differenceTo } from '../../domain/costs/correction';
import { OwnSalaryError } from '../../domain/costs/cost-errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import type { BookedAmounts, StandingAmount } from '../../domain/ports/booked-amounts.port';
import { onceOrNothing, type Operation, type OperationRequest } from '../once';
import type { CostPorts } from './cost-ports';

export interface RightAmount {
  readonly amount: number;
  readonly note: string;
}

export interface BookedCorrection {
  readonly operation: Operation | null;
  readonly walletId: string | null;
}

export const EXPENSE_CORRECTIONS: unique symbol = Symbol('ExpenseCorrections');
export const SALARY_CORRECTIONS: unique symbol = Symbol('SalaryCorrections');
export const AD_SPEND_CORRECTIONS: unique symbol = Symbol('AdSpendCorrections');

export class CorrectBookedAmountService {
  constructor(
    private readonly ports: Pick<CostPorts, 'keys' | 'ledger' | 'activity' | 'corrections'>,
    private readonly booked: BookedAmounts,
  ) {}

  async correct(
    caller: FinanceCaller,
    id: string,
    { amount, note }: RightAmount,
    request: OperationRequest,
  ): Promise<BookedCorrection> {
    const { booked } = this;
    const { keys, ledger, activity, corrections } = this.ports;
    const { scope, actorId } = caller;
    const operation = await onceOrNothing(keys, scope, request, async () => {
      const { standing, walletId, currency, storeId } = await this.lockStanding(caller, id);
      const added = differenceTo(amount, standing);
      if (added === 0) return null;
      const groupId = await booked.appendCorrection(scope, id, { amount: added, note, actorId });
      if (walletId !== null) {
        await ledger.postCorrection(scope, {
          ...{ walletId, type: booked.ledgerType, amount: -added, currency, groupId, note, actorId },
          ...{ occurredAt: new Date(), storeId: storeId ?? undefined },
        });
      }
      await activity.record(caller, booked.change, groupId);
      await corrections.amountCorrected(scope, { kind: booked.kind, aboutId: id, correctionId: groupId });
      return groupId;
    });
    return { operation, walletId: (await this.lockStanding(caller, id)).walletId };
  }

  private async lockStanding({ scope, actorId }: FinanceCaller, id: string): Promise<StandingAmount> {
    const standing = await this.booked.lockStanding(scope, id);
    const { paidToAdministratorId } = standing;
    if (paidToAdministratorId !== undefined && paidToAdministratorId === actorId) throw new OwnSalaryError();
    return standing;
  }
}
