import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  Cancellation,
  EventBus,
  Logger,
  type RequestContext,
  StockMovementEvent,
  TransactionalConnection,
} from '@vendure/core';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { OrderMoveRefusedError } from '../../domain/errors';
import { soldUnitsOf, unitsOnLiveFulfilmentsOf } from './vendure-order-rows';

@Injectable()
export class SoldUnitsGuard implements OnModuleInit {
  constructor(
    private readonly eventBus: EventBus,
    private readonly connection: TransactionalConnection,
  ) {}

  onModuleInit(): void {
    this.eventBus.registerBlockingEventHandler({
      event: StockMovementEvent,
      id: 'order-ops-sold-units-guard',
      handler: async ({ ctx, stockMovements }) => {
        for (const movement of stockMovements) {
          if (movement instanceof Cancellation) await this.refuseUnitsOfALiveFulfilment(ctx, movement);
        }
      },
    });
  }

  private async refuseUnitsOfALiveFulfilment(ctx: RequestContext, { orderLine }: Cancellation): Promise<void> {
    const sold = await soldUnitsOf(this.connection, ctx, orderLine.id);
    if (sold >= (await unitsOnLiveFulfilmentsOf(this.connection, ctx, orderLine.id))) return;
    const ids = { orderLineId: String(orderLine.id), variantId: String(orderLine.productVariantId) };
    Logger.warn(JSON.stringify({ event: 'order_ops.cancellation_refused', ...ids }), SoldUnitsGuard.name);
    throw new OrderMoveRefusedError(ORDER_OPS_ERROR_CODES.CANCEL_FULFILMENT_FIRST);
  }
}
