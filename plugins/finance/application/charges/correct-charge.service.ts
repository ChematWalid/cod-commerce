import { chargedSoFar, COMPENSATION_CHARGE_KINDS, CORRECTABLE_CHARGES } from '../../domain/charges/charge';
import {
  ChargeAbovePayoutError,
  ChargeOfLostParcelError,
  ChargePayoutUndoneError,
} from '../../domain/charges/charge-errors';
import { ChargeNotAFeeError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import { onceOrNothing, type Operation, type OperationRequest } from '../once';
import { type CarrierEntryRef, type ChargePorts, lockedEntry } from './charge-ports';

export interface BilledCharge extends CarrierEntryRef {
  readonly billed: number;
  readonly note: string;
}

export class CorrectChargeService {
  constructor(private readonly ports: ChargePorts) {}

  correct(
    caller: FinanceCaller,
    { billed, note, ...ref }: BilledCharge,
    request: OperationRequest,
  ): Promise<Operation | null> {
    const { charges, keys, activity, signals } = this.ports;
    const { scope, actorId } = caller;
    return onceOrNothing(keys, scope, request, async () => {
      const charge = await lockedEntry(this.ports, scope, ref);
      if (COMPENSATION_CHARGE_KINDS.includes(charge.kind)) throw new ChargeOfLostParcelError();
      const correction = CORRECTABLE_CHARGES.get(charge.kind);
      if (correction === undefined) throw new ChargeNotAFeeError();
      if (correction.isOnlyLowered && billed > charge.amount) throw new ChargeAbovePayoutError();
      const about = await charges.about(scope, charge.id);
      if (about.some(({ kind }) => kind === 'undo')) throw new ChargePayoutUndoneError();
      const amount = billed - chargedSoFar([charge, ...about]);
      if (amount === 0) return null;
      const { carrierAccountId, occurredAt, storeId, codOrderId, parcelId } = charge;
      const id = await charges.append(scope, {
        ...{ carrierAccountId, occurredAt, storeId, codOrderId, parcelId },
        ...{ kind: correction.kind, amount, aboutEntryId: charge.id, actorId, note },
      });
      await activity.record(caller, correction.change, id);
      await signals.corrected(scope, {
        ...{ kind: correction.kind, entryId: id, aboutEntryId: charge.id },
        ...{ carrierAccountId, storeId, codOrderId, parcelId },
      });
      return id;
    });
  }
}
