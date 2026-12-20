import { OutboxEventEntity, OutboxService } from '@cod/plugin-platform-outbox';
import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { DOMAIN_EVENT_NAMES, deviceTrustedPayloadSchema, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { ActionOrder, DeviceTrustPort } from '../domain/ports/order-actions.port';

const TOPIC = DOMAIN_EVENT_NAMES.DeviceTrusted;

/**
 * {@link DeviceTrustPort} as a `device.trusted` outbox event (D4104) in the caller's transaction, its payload checked
 * against the shared contract first, and only when the order has none yet (D4117). The spam engine (P4.S5) consumes it.
 */
@Injectable()
export class DeviceTrustOutbox implements DeviceTrustPort {
  private readonly events: TenantRepository<OutboxEventEntity>;

  constructor(
    @Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>,
    repositories: TenantRepositoryFactory,
  ) {
    this.events = repositories.for(OutboxEventEntity);
  }

  async trust(scope: TenantScope, order: ActionOrder, deviceId: string): Promise<boolean> {
    // shortcut: outbox rows live 7 days (D107) and the check takes no lock, so a re-trust after that or two requests
    // in the same instant announce again; add `cod_order.deviceTrustedAt` (a migration) if P4.S5 cannot dedupe.
    if ((await this.events.count(scope, { topic: TOPIC, aggregateId: order.id })) > 0) return false;
    const payload = deviceTrustedPayloadSchema.parse({ codOrderId: order.id, storeId: order.storeId, deviceId });
    await this.outbox.add(scope, { topic: TOPIC, aggregateId: order.id, storeId: order.storeId, payload });
    return true;
  }
}
