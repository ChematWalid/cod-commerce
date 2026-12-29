import type { ParcelEnd, TenantScope } from '@cod/shared';
import type { ReverseReturnFeeService } from '../charges/reverse-return-fee.service';
import type { ReleaseDeliveryService, VoidDelivery } from './release-delivery.service';

export interface VoidEnd extends VoidDelivery {
  readonly end: ParcelEnd;
  readonly carrierAccountId: string;
}

export class VoidEndService {
  constructor(
    private readonly fees: Pick<ReverseReturnFeeService, 'claimFeeOf' | 'reverse'>,
    private readonly deliveries: Pick<ReleaseDeliveryService, 'release'>,
  ) {}

  async apply(tx: TenantScope, { end, carrierAccountId, ...delivery }: VoidEnd): Promise<'posted' | 'ignored'> {
    const feeId = end === 'returned' ? await this.fees.claimFeeOf(tx, delivery.endId) : null;
    const isReleased = await this.deliveries.release(tx, delivery);
    const isReversed = await this.fees.reverse(tx, { carrierAccountId, feeId });
    return isReleased || isReversed ? 'posted' : 'ignored';
  }
}
