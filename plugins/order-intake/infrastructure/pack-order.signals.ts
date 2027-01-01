import { ORDER_CHANNELS, type OrderChannel, quietly } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { EventBus, type RequestContext, VendureEvent } from '@vendure/core';
import { PACK_ORDERS_METRIC, PLATFORM_METER_NAME } from '../domain/constants';
import type { PackOrdersPort } from '../domain/ports/intake-effects.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { toRequestContext } from './request-context';

class PackOrderPlacedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly channel: OrderChannel,
  ) {
    super();
  }
}

@Injectable()
export class PackOrderSignals implements PackOrdersPort, OnApplicationBootstrap {
  private orders: Counter | undefined;

  constructor(private readonly events: EventBus) {}

  onApplicationBootstrap(): void {
    for (const channel of ORDER_CHANNELS) this.count(0, channel);
    this.events.ofType(PackOrderPlacedEvent).subscribe(({ channel }) => {
      this.count(1, channel);
    });
  }

  async placed(ctx: OperationContext, channel: OrderChannel): Promise<void> {
    await this.events.publish(new PackOrderPlacedEvent(toRequestContext(ctx), channel));
  }

  private count(orders: number, channel: OrderChannel): void {
    quietly(() => {
      this.orders ??= metrics
        .getMeter(PLATFORM_METER_NAME)
        .createCounter(PACK_ORDERS_METRIC, { description: 'Orders placed with a pack in them, by channel' });
      this.orders.add(orders, { channel });
    });
  }
}
