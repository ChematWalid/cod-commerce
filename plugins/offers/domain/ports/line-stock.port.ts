import type { LineProblem } from '@cod/shared';
import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context.port';

export interface LineUnits {
  readonly variantId: string;
  readonly quantity: number;
}

export interface LineStockPort {
  problemsOf(ctx: OperationContext, scope: StoreScope, lines: readonly LineUnits[]): Promise<readonly LineProblem[]>;
}
