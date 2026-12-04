import { OutboxService } from '@cod/plugin-platform-outbox';
import { deviceTrustedPayloadSchema, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { ActionOrder, DeviceTrustPort } from '../domain/ports/order-actions.port';

/**
 * {@link DeviceTrustPort} as a `device.trusted` outbox event (D4104) in the caller's transaction, its payload checked
 * against the shared contract first. The spam engine (P4.S5) consumes it.
 */
@Injectable()
export class DeviceTrustOutbox implements DeviceTrustPort {
  constructor(@Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>) {}

  async trust(scope: TenantScope, order: ActionOrder, deviceId: string): Promise<void> {
    const payload = deviceTrustedPayloadSchema.parse({ codOrderId: order.id, storeId: order.storeId, deviceId });
    await this.outbox.add(scope, { topic: 'device.trusted', aggregateId: order.id, storeId: order.storeId, payload });
  }
}
