import { OutboxService } from '@cod/plugin-platform-outbox';
import { parcelStatusChangedPayloadSchema, type ParcelStatusChangedInput, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { ParcelEvents } from '../domain/ports/apply-parcel-event.port';

/** `parcel.status_changed`, in the transaction that moves the parcel (ADR 0016 §1). */
@Injectable()
export class OutboxParcelEvents implements ParcelEvents {
  constructor(@Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>) {}

  async statusChanged(scope: TenantScope, input: ParcelStatusChangedInput): Promise<void> {
    const payload = parcelStatusChangedPayloadSchema.parse(input);
    const { codOrderId, storeId } = payload;
    await this.outbox.add(scope, {
      topic: 'parcel.status_changed',
      aggregateId: codOrderId,
      storeId,
      payload,
    });
  }
}
