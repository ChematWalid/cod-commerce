import type { TenantScope } from '@cod/shared';
import type { ReturnedParcel } from '../../domain/charges/charge';
import { type ChargePorts, requireCarrier } from './charge-ports';

export class PostReturnFeeService {
  constructor(private readonly ports: ChargePorts) {}

  async post(tx: TenantScope, { endId, deliveryType, returnedAt, ...parcel }: ReturnedParcel): Promise<void> {
    const { keys, carriers, settings, charges } = this.ports;
    const { carrierAccountId } = parcel;
    const key = `fee:${endId}`;
    if (!(await keys.claim(tx, key)).isNew) return;
    await requireCarrier(carriers, tx, carrierAccountId);
    const amount = (await carriers.returnFeeOf(tx, carrierAccountId, deliveryType)) ?? (await settings.returnFee(tx));
    if (amount === 0) return;
    const id = await charges.append(tx, { ...parcel, kind: 'return-fee', amount, occurredAt: returnedAt });
    await keys.settle(tx, key, id);
  }
}
