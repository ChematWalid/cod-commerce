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
import { SoldOnOtherTermsError } from '../domain/errors';
import { GoodsMoveEntity } from './goods-move.entity';

const RECORD_MOVES_SQL = `
  INSERT INTO goods_move
    ("businessId", "storeId", "movementId", "codOrderId", "variantId", "fulfilmentId", "units", "isCounted",
     "countedVariantId", "unitCost", "costFilledAt", "shelfCounts")
  SELECT o."businessId", o."storeId", m.id, o.id, m."productVariantId", $3::int, -m.quantity,
    item.id IS NOT NULL, item."variantId", COALESCE(item."unitCost", filled."unitCost"), filled."costFilledAt",
    COALESCE(item."shelfCounts", 0)
  FROM stock_movement m
  JOIN order_line line ON line.id = m."orderLineId"
  JOIN cod_order o ON o."orderId" = line."orderId"
  LEFT JOIN inventory_item item ON m.id = ANY($2::int[]) AND item."businessId" = o."businessId"
    AND item."storeId" = o."storeId" AND item."variantId" = m."productVariantId"
  LEFT JOIN LATERAL (
    SELECT earlier."unitCost", earlier."costFilledAt"
    FROM goods_move earlier
    JOIN fulfillment f ON f.id = earlier."fulfilmentId" AND f.state <> 'Cancelled'
    WHERE earlier."businessId" = o."businessId" AND earlier."storeId" = o."storeId" AND earlier."codOrderId" = o.id
      AND earlier."variantId" = m."productVariantId" AND earlier.units > 0 AND earlier."costFilledAt" IS NOT NULL
    ORDER BY earlier."movementId" DESC
    LIMIT 1
  ) filled ON item."unitCost" IS NULL
  WHERE m.id = ANY($1::int[]) AND NOT EXISTS (
    SELECT 1 FROM cod_order_item pack
    JOIN cod_order_item_component packed ON packed."businessId" = pack."businessId"
      AND packed."storeId" = pack."storeId" AND packed."itemId" = pack.id
    WHERE pack."businessId" = o."businessId" AND pack."storeId" = o."storeId" AND pack."codOrderId" = o.id
      AND pack."variantId" = m."productVariantId")`;

const OUT_ON_OTHER_TERMS_SQL = `
  SELECT 1
  FROM goods_move sale
  JOIN goods_move earlier ON earlier."businessId" = sale."businessId" AND earlier."storeId" = sale."storeId"
    AND earlier."codOrderId" = sale."codOrderId" AND earlier."variantId" = sale."variantId"
    AND earlier.units > 0 AND earlier."fulfilmentId" <> sale."fulfilmentId"
  JOIN fulfillment f ON f.id = earlier."fulfilmentId" AND f.state <> 'Cancelled'
  WHERE sale."movementId" = ANY($1::int[]) AND sale.units > 0
    AND (earlier."isCounted" <> sale."isCounted"
      OR (sale."isCounted" AND earlier."unitCost" IS DISTINCT FROM sale."unitCost"))
  LIMIT 1`;

@Injectable()
export class SaleRecorder implements OnModuleInit {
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
    const moves = this.connection.getRepository(ctx, GoodsMoveEntity);
    await moves.query(RECORD_MOVES_SQL, [movementIds, countedIds, fulfilmentId]);
    const onOtherTerms = await moves.query<unknown[]>(OUT_ON_OTHER_TERMS_SQL, [movementIds]);
    if (onOtherTerms.length > 0) throw new SoldOnOtherTermsError();
  }
}
