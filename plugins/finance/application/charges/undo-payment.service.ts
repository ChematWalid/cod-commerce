import { PLATFORM_CURRENCY_CODE } from '@cod/shared';
import { ChargeAlreadyUndoneError, ChargeNotAPaymentError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import { once, type Operation, type OperationRequest } from '../once';
import { type CarrierEntryRef, type ChargePorts, lockedEntry } from './charge-ports';

export interface PaymentUndo extends CarrierEntryRef {
  readonly note: string;
}

export class UndoPaymentService {
  constructor(private readonly ports: ChargePorts) {}

  undo(caller: FinanceCaller, { note, ...ref }: PaymentUndo, request: OperationRequest): Promise<Operation> {
    const { charges, ledger, keys, activity } = this.ports;
    const { scope, actorId } = caller;
    return once(keys, scope, request, async () => {
      const paid = await lockedEntry(this.ports, scope, ref);
      if (paid.kind !== 'paid-in-cash') throw new ChargeNotAPaymentError();
      if ((await charges.about(scope, paid.id)).length > 0) throw new ChargeAlreadyUndoneError();
      const { carrierAccountId } = ref;
      const undone = { carrierAccountId, amount: -paid.amount, occurredAt: new Date(), actorId, note };
      const walletId = await ledger.walletOfGroup(scope, paid.id, paid.occurredAt);
      const id = await charges.append(scope, { ...undone, kind: 'undo', aboutEntryId: paid.id });
      await ledger.postToOpenWallet(scope, {
        ...undone,
        walletId,
        type: 'undo',
        currency: PLATFORM_CURRENCY_CODE,
        groupId: id,
      });
      await activity.record(caller, 'charge-payment-undone', id);
      return id;
    });
  }
}
