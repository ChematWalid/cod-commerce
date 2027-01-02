import type { ParcelEnd, TenantScope } from '@cod/shared';
import type { CollectionSignals } from '../../domain/ports/collection-events.port';
import type { HeldCash } from '../../domain/ports/held-cash.port';
import type { ReverseReturnFeeService } from '../charges/reverse-return-fee.service';
import type { ReleaseDeliveryService, VoidDelivery } from './release-delivery.service';

export interface VoidEnd extends VoidDelivery {
  readonly end: ParcelEnd;
  readonly carrierAccountId: string;
}

export class VoidEndService {
  constructor(
    private readonly orders: Pick<HeldCash, 'lockOrders'>,
    private readonly fees: Pick<ReverseReturnFeeService, 'claimFeeOf' | 'reverse'>,
    private readonly deliveries: Pick<ReleaseDeliveryService, 'releaseOfLockedOrder'>,
    private readonly signals: Pick<CollectionSignals, 'endVoided'>,
  ) {}

  async apply(tx: TenantScope, { end, carrierAccountId, ...delivery }: VoidEnd): Promise<'posted' | 'ignored'> {
    await this.orders.lockOrders(tx, [delivery.codOrderId]);
    const feeId = end === 'returned' ? await this.fees.claimFeeOf(tx, delivery.endId) : null;
    const isReleased = await this.deliveries.releaseOfLockedOrder(tx, delivery);
    const isReversed = await this.fees.reverse(tx, { carrierAccountId, feeId });
    const facts = { ...delivery, carrierAccountId };
    if (isReleased) await this.signals.endVoided(tx, 'delivery.released', facts);
    if (isReversed) await this.signals.endVoided(tx, 'return_fee.reversed', facts);
    return isReleased || isReversed ? 'posted' : 'ignored';
  }
}
