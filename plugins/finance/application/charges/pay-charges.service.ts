import { PLATFORM_CURRENCY_CODE } from '@cod/shared';
import { ChargeAboveOpenError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import { once, type Operation, type OperationRequest } from '../once';
import { type ChargePorts, requireCarrier } from './charge-ports';

export interface ChargePayment {
  readonly carrierAccountId: string;
  readonly walletId: string;
  readonly amount: number;
  readonly note?: string;
}

export class PayChargesService {
  constructor(private readonly ports: ChargePorts) {}

  pay(
    caller: FinanceCaller,
    { carrierAccountId, walletId, amount, note }: ChargePayment,
    request: OperationRequest,
  ): Promise<Operation> {
    const { carriers, lock, charges, ledger, keys, activity } = this.ports;
    const { scope, actorId } = caller;
    return once(keys, scope, request, async () => {
      await requireCarrier(carriers, scope, carrierAccountId);
      await lock.hold(scope, carrierAccountId);
      if (BigInt(amount) > (await charges.open(scope, carrierAccountId)).amount) throw new ChargeAboveOpenError();
      const paid = { carrierAccountId, amount: -amount, occurredAt: new Date(), actorId, note };
      const id = await charges.append(scope, { ...paid, kind: 'paid-in-cash' });
      await ledger.postToOpenWallet(scope, {
        ...paid,
        walletId,
        type: 'carrier-charge-paid',
        currency: PLATFORM_CURRENCY_CODE,
        groupId: id,
      });
      await activity.record(caller, 'charge-paid', id);
      return id;
    });
  }
}
