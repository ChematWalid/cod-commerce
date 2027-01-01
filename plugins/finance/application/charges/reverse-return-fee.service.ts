import type { TenantScope } from '@cod/shared';
import { chargedSoFar, returnFeeKey } from '../../domain/charges/charge';
import { ChargeNotFoundError } from '../../domain/errors';
import type { ChargePorts } from './charge-ports';

export interface ChargedReturn {
  readonly carrierAccountId: string;
  readonly feeId: string | null;
}

export class ReverseReturnFeeService {
  constructor(private readonly ports: Pick<ChargePorts, 'keys' | 'lock' | 'charges'>) {}

  async claimFeeOf(tx: TenantScope, endId: string): Promise<string | null> {
    return (await this.ports.keys.claim(tx, returnFeeKey(endId))).resultId;
  }

  async reverse(tx: TenantScope, { carrierAccountId, feeId }: ChargedReturn): Promise<boolean> {
    if (feeId === null) return false;
    const { lock, charges } = this.ports;
    await lock.hold(tx, carrierAccountId);
    const fee = await charges.find(tx, carrierAccountId, feeId);
    if (fee === null) throw new ChargeNotFoundError();
    const about = await charges.about(tx, feeId);
    const charged = chargedSoFar([fee, ...about]);
    if (charged === 0 || about.some(({ kind }) => kind === 'fee-reversed')) return false;
    const { occurredAt, storeId, codOrderId, parcelId } = fee;
    await charges.append(tx, {
      ...{ carrierAccountId, occurredAt, storeId, codOrderId, parcelId },
      ...{ kind: 'fee-reversed', amount: -charged, aboutEntryId: feeId },
    });
    return true;
  }
}
