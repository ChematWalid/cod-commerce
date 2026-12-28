import { VariantStockRules } from '@cod/plugin-order-intake';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  Cancellation,
  EventBus,
  FulfillmentStateTransitionEvent,
  type ID,
  type RequestContext,
  Sale,
  type StockMovement,
  StockMovementEvent,
  TransactionalConnection,
} from '@vendure/core';
import { GoodsMoveEntity } from './goods-move.entity';

const RECORD_MOVES_SQL = `
  INSERT INTO goods_move
    ("businessId", "storeId", "movementId", "codOrderId", "variantId", "fulfilmentId", "units", "isCounted", "unitCost")
  SELECT o."businessId", o."storeId", m.id, o.id, m."productVariantId", $3::int, -m.quantity,
    item.id IS NOT NULL, item."unitCost"
  FROM stock_movement m
  JOIN order_line line ON line.id = m."orderLineId"
  JOIN cod_order o ON o."orderId" = line."orderId"
  LEFT JOIN inventory_item item ON m.id = ANY($2::int[]) AND item."businessId" = o."businessId"
    AND item."storeId" = o."storeId" AND item."variantId" = m."productVariantId"
  WHERE m.id = ANY($1::int[])`;

@Injectable()
export class GoodsMoveRecorder implements OnModuleInit {
  private readonly movingFulfilments = new WeakMap<RequestContext, string>();

  constructor(
    private readonly events: EventBus,
    private readonly connection: TransactionalConnection,
    private readonly rules: VariantStockRules,
  ) {}

  onModuleInit(): void {
    this.events.registerBlockingEventHandler({
      event: FulfillmentStateTransitionEvent,
      id: 'inventory-moving-fulfilment',
      handler: ({ ctx, fulfillment }) => {
        this.movingFulfilments.set(ctx, String(fulfillment.id));
      },
    });
    this.events.registerBlockingEventHandler({
      event: StockMovementEvent,
      id: 'inventory-goods-moves',
      handler: ({ ctx, stockMovements }) => this.record(ctx, stockMovements),
    });
  }

  private async record(ctx: RequestContext, movements: readonly StockMovement[]): Promise<void> {
    const ofOrders = movements.filter((movement) => movement instanceof Sale || movement instanceof Cancellation);
    if (ofOrders.length === 0) return;
    const countedIds: ID[] = [];
    for (const { id, productVariant } of ofOrders) {
      if (await this.rules.isCounted(ctx, productVariant)) countedIds.push(id);
    }
    const movementIds = ofOrders.map(({ id }) => id);
    const fulfilmentId = this.movingFulfilments.get(ctx) ?? null;
    await this.connection
      .getRepository(ctx, GoodsMoveEntity)
      .query(RECORD_MOVES_SQL, [movementIds, countedIds, fulfilmentId]);
  }
}
