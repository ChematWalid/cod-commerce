import type { BuiltOrder, OrderBuildRequest, OrderRecipient, QuotedLine } from '../order-build';
import type { OperationContext } from './operation-context.port';
import type { VendureGoods } from './vendure-goods.port';

export interface OrderWriterPort extends VendureGoods {
  ensureGuest(ctx: OperationContext, businessId: string, recipient: OrderRecipient): Promise<string>;
  openOrder(ctx: OperationContext, lines: readonly QuotedLine[]): Promise<string>;
  arrangeOrder(ctx: OperationContext, orderId: string, request: OrderBuildRequest): Promise<BuiltOrder>;
  addCodPayment(ctx: OperationContext, orderId: string): Promise<void>;
  transitionPending(ctx: OperationContext, orderId: string): Promise<void>;
  setOrderNumber(ctx: OperationContext, orderId: string, orderNumber: string): Promise<void>;
}
