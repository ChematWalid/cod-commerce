import { chargedSoFar } from '../../domain/charges/charge';
import { ChargeNotAFeeError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import { onceOrNothing, type Operation, type OperationRequest } from '../once';
import { type CarrierEntryRef, type ChargePorts, lockedEntry } from './charge-ports';

export interface BilledFee extends CarrierEntryRef {
  readonly billed: number;
  readonly note: string;
}

export class CorrectFeeService {
  constructor(private readonly ports: ChargePorts) {}

  correct(
    caller: FinanceCaller,
    { billed, note, ...ref }: BilledFee,
    request: OperationRequest,
  ): Promise<Operation | null> {
    const { charges, keys, activity } = this.ports;
    const { scope, actorId } = caller;
    return onceOrNothing(keys, scope, request, async () => {
      const fee = await lockedEntry(this.ports, scope, ref);
      if (fee.kind !== 'return-fee') throw new ChargeNotAFeeError();
      const amount = billed - chargedSoFar([fee, ...(await charges.about(scope, fee.id))]);
      if (amount === 0) return null;
      const { carrierAccountId, occurredAt, storeId, codOrderId, parcelId } = fee;
      const id = await charges.append(scope, {
        ...{ carrierAccountId, occurredAt, storeId, codOrderId, parcelId },
        ...{ kind: 'fee-correction', amount, aboutEntryId: fee.id, actorId, note },
      });
      await activity.record(caller, 'charge-corrected', id);
      return id;
    });
  }
}
