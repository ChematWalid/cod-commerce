import { OutboxService } from '@cod/plugin-platform-outbox';
import {
  DOMAIN_EVENT_NAMES,
  parcelEndCorrectedPayloadSchema,
  type ParcelEndCorrectedInput,
  parcelStatusChangedPayloadSchema,
  type ParcelStatusChangedInput,
  type TenantScope,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { ParcelEvents } from '../domain/ports/apply-parcel-event.port';

/** What becomes of parcels, in the transaction that writes it (ADR 0016 §1). */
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

  async endCorrected(scope: TenantScope, input: ParcelEndCorrectedInput): Promise<void> {
    const payload = parcelEndCorrectedPayloadSchema.parse(input);
    const { codOrderId, storeId } = payload;
    const topic = DOMAIN_EVENT_NAMES.ParcelEndCorrected;
    await this.outbox.add(scope, { topic, aggregateId: codOrderId, storeId, payload });
  }
}
