import type { OriginalOrder } from '../found-order';
import type { IntakeScope } from '../intake';
import type { OperationContext } from './operation-context.port';

export interface OriginalOrdersPort {
  find(ctx: OperationContext, scope: IntakeScope, codOrderId: string): Promise<OriginalOrder>;
}
