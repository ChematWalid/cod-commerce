import { OutboxService } from '@cod/plugin-platform-outbox';
import { DOMAIN_EVENT_NAMES, returnMissingSettledPayloadSchema, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { MissingEvents, MissingGoods, MissingSettlement } from '../domain/ports/missing-units.port';

@Injectable()
export class MissingSettledOutbox implements MissingEvents {
  constructor(@Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>) {}

  async settled(
    scope: TenantScope,
    { returnId, codOrderId, storeId, variantId }: MissingGoods,
    { id: settlementId, settledAt }: MissingSettlement,
  ): Promise<void> {
    const facts = { settlementId, returnId, codOrderId, storeId, variantId, recordedAt: settledAt.toISOString() };
    await this.outbox.add(scope, {
      topic: DOMAIN_EVENT_NAMES.ReturnMissingSettled,
      aggregateId: codOrderId,
      storeId,
      dedupeKey: settlementId,
      payload: returnMissingSettledPayloadSchema.parse(facts),
    });
  }
}
