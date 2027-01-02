import { quietly, type UnitsInTheWayKind } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { INVENTORY_METER_NAME, INVENTORY_METRICS } from '../domain/constants';
import type { StockGuardTelemetry } from '../domain/ports/stock-guard-telemetry.port';
import type { StoreScope } from '../domain/ports/stock-desk.port';

const LOG_CONTEXT = 'Inventory';

@Injectable()
export class StockGuardSignals implements StockGuardTelemetry {
  private blocked: Counter | undefined;

  removalBlocked(
    { scope: { businessId }, storeId }: StoreScope,
    variantIds: readonly string[],
    kinds: ReadonlySet<UnitsInTheWayKind>,
  ): void {
    quietly(() => {
      this.blocked ??= metrics.getMeter(INVENTORY_METER_NAME).createCounter(INVENTORY_METRICS.removalsBlocked, {
        description: 'Options and products not removed because units of them are left, by where the units are',
      });
      for (const kind of kinds) this.blocked.add(1, { kind });
    });
    const facts = { businessId, storeId, variantIds, kinds: [...kinds] };
    Logger.info(JSON.stringify({ event: 'inventory.removal_blocked', ...facts }), LOG_CONTEXT);
  }
}
