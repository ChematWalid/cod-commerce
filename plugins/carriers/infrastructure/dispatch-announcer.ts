import { CodOrderAssignmentReader, CodOrderCarrierWriter } from '@cod/plugin-order-intake';
import { OutboxService } from '@cod/plugin-platform-outbox';
import {
  type CodOrderState,
  type OrderDispatchedPayload,
  orderDispatchedPayloadSchema,
  type TenantScope,
  UNSHIPPED_STATES,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { DispatchAnnouncer, DispatchedParcel } from '../domain/ports/dispatch-job.port';
import { CarrierAccountRepository } from './carrier-account.repository';

/** The states of an order that did not leave, whatever the carrier has. */
const HELD_BACK: readonly CodOrderState[] = [...UNSHIPPED_STATES, 'Cancelled'];

/** The copies on `cod_order` and the `order.dispatched` event, in the transaction that ships (D5119, ADR 0016). */
@Injectable()
export class OutboxDispatchAnnouncer implements DispatchAnnouncer {
  constructor(
    private readonly orders: CodOrderCarrierWriter,
    private readonly statuses: CodOrderAssignmentReader,
    private readonly accounts: CarrierAccountRepository,
    @Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>,
  ) {}

  async dispatched(scope: TenantScope, parcel: DispatchedParcel): ReturnType<DispatchAnnouncer['dispatched']> {
    const { codOrderId, storeId, parcelId, orderId, carrierAccountId, trackingNumber, dispatchedAt } = parcel;
    const account = await this.accounts.named(scope, carrierAccountId);
    if (account === null) throw new Error(`Parcel ${parcelId} names an account the business does not have`);
    await this.orders.markDispatched(scope, parcel);
    // Moved by hand while the carrier took it: the copies say where the parcel is, but nobody is told it is coming.
    const order = await this.statuses.factsOf(scope, codOrderId, { lock: false });
    if (order !== undefined && HELD_BACK.includes(order.status)) return { heldIn: order.status };
    const payload: OrderDispatchedPayload = orderDispatchedPayloadSchema.parse({
      codOrderId,
      orderId,
      storeId,
      parcelId,
      carrierAccountId,
      system: account.system,
      trackingNumber,
      dispatchedAt: dispatchedAt.toISOString(),
    });
    await this.outbox.add(scope, { topic: 'order.dispatched', aggregateId: codOrderId, storeId, payload });
    return { heldIn: null };
  }
}
