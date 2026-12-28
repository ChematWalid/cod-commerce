import { heldUnitsOfLines, VariantStockRules } from '@cod/plugin-order-intake';
import { Injectable } from '@nestjs/common';
import {
  type FulfillmentTransitionData,
  type OrderLine,
  type RequestContext,
  TransactionalConnection,
} from '@vendure/core';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { OrderMoveRefusedError } from '../../domain/errors';
import { soldUnitsOf, unitsOnLiveFulfilmentsOf, variantOf } from './vendure-order-rows';

@Injectable()
export class SaleWithinHold {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly rules: VariantStockRules,
  ) {}

  async assertFor(fromState: string, toState: string, moved: FulfillmentTransitionData): Promise<void> {
    if (fromState !== 'Created' || toState !== 'Pending') return;
    const sold = new Set(moved.fulfillment.lines.map(({ orderLineId }) => String(orderLineId)));
    for (const line of moved.orders.flatMap(({ lines }) => lines)) {
      if (!sold.has(String(line.id)) || (await this.wasHeld(moved.ctx, line))) continue;
      const variant = await variantOf(this.connection, moved.ctx, line.productVariantId);
      if (await this.rules.isCounted(moved.ctx, variant)) {
        throw new OrderMoveRefusedError(ORDER_OPS_ERROR_CODES.ORDER_OUT_OF_STOCK);
      }
    }
  }

  private async wasHeld(ctx: RequestContext, line: OrderLine): Promise<boolean> {
    const soldMoreThanHeld = ((await heldUnitsOfLines(this.connection, ctx, [line.id])).get(String(line.id)) ?? 0) < 0;
    if (soldMoreThanHeld) return false;
    const soldUnits = await soldUnitsOf(this.connection, ctx, line.id);
    return soldUnits >= (await unitsOnLiveFulfilmentsOf(this.connection, ctx, line.id));
  }
}
