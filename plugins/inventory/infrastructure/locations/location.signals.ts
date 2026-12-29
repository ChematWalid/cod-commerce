import { DomainError, quietly } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import { INVENTORY_METER_NAME, INVENTORY_METRICS, INVENTORY_SPANS } from '../../domain/constants';
import type { LocationTelemetry } from '../../domain/ports/location-telemetry.port';
import type { LocationActivity, LocationActivityLog } from '../../domain/ports/locations.port';
import { contextOf } from '../scope-context';

const LOG_CONTEXT = 'Inventory';

class LocationChangedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly facts: Readonly<Record<string, unknown>>,
  ) {
    super();
  }
}

const info = (event: string, facts: object): void => {
  Logger.info(JSON.stringify({ event, ...facts }), LOG_CONTEXT);
};

const traced = <T>(name: string, work: () => Promise<T>): Promise<T> =>
  trace.getTracer(INVENTORY_METER_NAME).startActiveSpan(name, async (span) => {
    try {
      return await work();
    } catch (error: unknown) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });

@Injectable()
export class LocationSignals implements LocationTelemetry, OnApplicationBootstrap {
  private transfers: Counter | undefined;

  constructor(private readonly events: EventBus) {}

  onApplicationBootstrap(): void {
    this.events.ofType(LocationChangedEvent).subscribe(({ facts }) => {
      info('inventory.location_changed', facts);
    });
  }

  telling(log: LocationActivityLog): LocationActivityLog {
    return {
      recordLocation: async (caller, activity) => {
        await log.recordLocation(caller, activity);
        const facts = changeFactsOf(caller.scope.businessId, caller.storeId, activity);
        await this.events.publish(new LocationChangedEvent(contextOf(caller.scope), facts));
      },
    };
  }

  async transfer(...[body, work]: Parameters<LocationTelemetry['transfer']>): Promise<void> {
    try {
      const { businessId, storeId, outcome } = await traced(INVENTORY_SPANS.transfer, work);
      this.count(outcome);
      info('inventory.transfer', { businessId, storeId, ...body, outcome });
    } catch (error: unknown) {
      this.count(error instanceof DomainError ? 'refused' : 'failed');
      throw error;
    }
  }

  async consolidate(
    ...[{ toLocationId }, work]: Parameters<LocationTelemetry['consolidate']>
  ): ReturnType<LocationTelemetry['consolidate']> {
    const done = await traced(INVENTORY_SPANS.consolidate, work);
    const { businessId, storeId, left } = done;
    info('inventory.consolidate', { businessId, storeId, toLocationId, left });
    return done;
  }

  private count(outcome: string): void {
    quietly(() => {
      this.transfers ??= metrics
        .getMeter(INVENTORY_METER_NAME)
        .createCounter(INVENTORY_METRICS.stockTransfers, { description: 'Transfer requests, by outcome' });
      this.transfers.add(1, { outcome });
    });
  }
}

const changeFactsOf = (
  businessId: string,
  storeId: string,
  { action, locationId, changedFields }: LocationActivity,
): Record<string, unknown> => ({ businessId, storeId, locationId, action, changedFields });
