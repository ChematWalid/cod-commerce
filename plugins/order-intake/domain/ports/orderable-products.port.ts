import type { IntakeScope } from '../intake';
import type { OperationContext } from './operation-context.port';

export interface OrderableProductsPort {
  notOrderable(ctx: OperationContext, scope: IntakeScope, variantIds: readonly string[]): Promise<readonly string[]>;
}
