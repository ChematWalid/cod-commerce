import type { PackedUnits } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import {
  type OrderLine,
  OrderModifier,
  OrderService,
  type ProductVariant,
  ProductVariantService,
  type RequestContext,
} from '@vendure/core';
import { SENT_LINES_STEP } from '../../domain/constants';
import { OrderBuildRefusedError } from '../../domain/errors';
import type { QuotedLine } from '../../domain/order-build';
import type { OperationContext } from '../../domain/ports/operation-context.port';
import type { SentLinesPort } from '../../domain/ports/sent-lines.port';
import { toRequestContext } from '../request-context';
import { contentLineOf, type NewOrderLine, soldLineOf } from '../vendure-order-writer';

const isKept = ({ deletedAt }: ProductVariant): boolean => deletedAt === null;

@Injectable()
export class SentLinesWriter implements SentLinesPort {
  constructor(
    private readonly orders: OrderService,
    private readonly modifier: OrderModifier,
    private readonly variants: ProductVariantService,
  ) {}

  async areAllInStore(ctx: OperationContext, variantIds: readonly string[]): Promise<boolean> {
    const wanted = [...new Set(variantIds)];
    const found = await this.variants.findByIds(toRequestContext(ctx), wanted);
    return found.filter(isKept).length === wanted.length;
  }

  async openOrder(ctx: OperationContext, lines: readonly QuotedLine[]): Promise<string> {
    const requestContext = toRequestContext(ctx);
    const { id } = await this.orders.create(requestContext);
    await this.add(requestContext, String(id), lines.map(soldLineOf));
    return String(id);
  }

  async setContents(ctx: OperationContext, orderId: string, contents: readonly PackedUnits[]): Promise<void> {
    if (contents.length > 0) await this.add(toRequestContext(ctx), orderId, contents.map(contentLineOf));
  }

  private async add(ctx: RequestContext, orderId: string, items: readonly NewOrderLine[]): Promise<void> {
    const order = await this.orders.findOne(ctx, orderId);
    if (order === undefined) throw new OrderBuildRefusedError(SENT_LINES_STEP, 'the order is gone');
    const added = new Set<OrderLine>();
    for (const { productVariantId, quantity, customFields } of items) {
      const line = await this.modifier.getOrCreateOrderLine(ctx, order, productVariantId, customFields);
      added.add(await this.modifier.updateOrderLineQuantity(ctx, line, line.quantity + quantity, order));
    }
    await this.orders.applyPriceAdjustments(ctx, order, [...added]);
  }
}
