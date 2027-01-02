import { ClientIpResolver } from '@cod/plugin-rate-limit';
import { ActivityRecordEvent, requestOrigin } from '@cod/plugin-rbac/member-access';
import { ACTIVITY_ENTITY_TYPES as T, type ActivityAction, type ActivityEntityType, toStoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { EventBus } from '@vendure/core';
import type { LocationActivity, LocationActivityLog } from '../domain/ports/locations.port';
import type { PackagingActivity, PackagingActivityLog } from '../domain/ports/packaging.port';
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
export class StockActivityAdapter
  implements StockActivityLog, LocationActivityLog, SheetActivityLog, PackagingActivityLog
{
  constructor(
    private readonly events: EventBus,
    private readonly ips: ClientIpResolver,
  ) {}

  record(caller: StockCaller, { action, variant, summary, reason, moved }: StockActivity): Promise<void> {
    return this.publish(caller, {
      action,
      summary,
      entityType: T.STOCK_ITEM,
      entityId: variant.variantId,
      diff: { name: variant.name, ...(reason === undefined ? {} : { reason }), ...moved },
    });
  }

  recordLocation(caller: StockCaller, activity: LocationActivity): Promise<void> {
    const { action, locationId, name, changedFields, summary = `Stock location changed: ${name}` } = activity;
    return this.publish(caller, {
      action,
      summary,
      entityType: T.STOCK_LOCATION,
      entityId: locationId,
      diff: { name, ...(changedFields === undefined ? {} : { changedFields }) },
    });
  }

  recordPackaging(caller: StockCaller, activity: PackagingActivity): Promise<void> {
    const { action, packagingId, name, ...more } = activity;
    return this.publish(caller, {
      action,
      summary: `Packaging changed: ${name}`,
      entityType: T.PACKAGING,
      entityId: packagingId,
      diff: { name, ...more },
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
      new ActivityRecordEvent(
        ctx,
        {
          ...entry,
          storeId: toStoreId(storeId),
          actorAdministratorId: actorId,
          ...requestOrigin(ctx, this.ips),
        },
        { businessId: scope.businessId },
      ),
    );
  }
}
