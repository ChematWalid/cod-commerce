import { ClientIpResolver } from '@cod/plugin-rate-limit';
import { ActivityRecordEvent } from '@cod/plugin-rbac/member-access';
import { ACTIVITY_ENTITY_TYPES, toStoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { EventBus } from '@vendure/core';
import type { StockActivity, StockActivityLog, StockCaller } from '../domain/ports/stock-desk.port';
import { contextOf } from './scope-context';

@Injectable()
export class StockActivityAdapter implements StockActivityLog {
  constructor(
    private readonly events: EventBus,
    private readonly ips: ClientIpResolver,
  ) {}

  async record(
    { scope, storeId, actorId }: StockCaller,
    { action, variant, summary, reason }: StockActivity,
  ): Promise<void> {
    const ctx = contextOf(scope);
    await this.events.publish(
      new ActivityRecordEvent(ctx, {
        action,
        summary,
        storeId: toStoreId(storeId),
        entityType: ACTIVITY_ENTITY_TYPES.STOCK_ITEM,
        entityId: variant.variantId,
        diff: { name: variant.name, ...(reason === undefined ? {} : { reason }) },
        actorAdministratorId: actorId,
        ip: ctx.req === undefined ? null : this.ips.resolve(ctx.req),
        userAgent: ctx.req?.headers['user-agent'] ?? null,
      }),
    );
  }
}
