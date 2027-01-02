import type { PackedUnits } from '@cod/shared';
import type { OperationContext } from './operation-context.port';

export interface VendureGoods {
  setContents(ctx: OperationContext, orderId: string, contents: readonly PackedUnits[]): Promise<void>;
}
