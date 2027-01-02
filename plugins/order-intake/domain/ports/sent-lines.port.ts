import type { QuotedLine } from '../order-build';
import type { OperationContext } from './operation-context.port';
import type { VendureGoods } from './vendure-goods.port';

export interface SentLinesPort extends VendureGoods {
  areAllInStore(ctx: OperationContext, variantIds: readonly string[]): Promise<boolean>;
  openOrder(ctx: OperationContext, lines: readonly QuotedLine[]): Promise<string>;
}
