import { ClientIpResolver } from '@cod/plugin-rate-limit';
import { ActivityRecordEvent } from '@cod/plugin-rbac/member-access';
import { ACTIVITY_ENTITY_TYPES as T, type ActivityAction, type ActivityEntityType, toStoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { EventBus } from '@vendure/core';
import type { StockActivity, StockActivityLog, StockCaller } from '../domain/ports/stock-desk.port';
import type { SheetActivity, SheetActivityLog } from '../domain/ports/stock-sheet.port';
import { contextOf } from './scope-context';

interface ActivityEntry {
  readonly action: ActivityAction;
  readonly summary: string;
  readonly entityType: ActivityEntityType;
  readonly entityId: string;
  readonly diff: Readonly<Record<string, unknown>>;
}

@Injectable()
export class StockActivityAdapter implements StockActivityLog, SheetActivityLog {
  constructor(
    private readonly events: EventBus,
    private readonly ips: ClientIpResolver,
  ) {}

  record(caller: StockCaller, { action, variant, summary, reason }: StockActivity): Promise<void> {
    return this.publish(caller, {
      action,
      summary,
      entityType: T.STOCK_ITEM,
      entityId: variant.variantId,
      diff: { name: variant.name, ...(reason === undefined ? {} : { reason }) },
    });
  }

  recordSheet(caller: StockCaller, { action, sheetId, summary, rowCount }: SheetActivity): Promise<void> {
    return this.publish(caller, {
      action,
      summary,
      entityType: T.STOCK_SHEET,
      entityId: sheetId,
      diff: { rowCount },
    });
  }

  private async publish({ scope, storeId, actorId }: StockCaller, entry: ActivityEntry): Promise<void> {
    const ctx = contextOf(scope);
    await this.events.publish(
      new ActivityRecordEvent(ctx, {
        ...entry,
        storeId: toStoreId(storeId),
        actorAdministratorId: actorId,
        ip: ctx.req === undefined ? null : this.ips.resolve(ctx.req),
        userAgent: ctx.req?.headers['user-agent'] ?? null,
      }),
    );
  }
}
