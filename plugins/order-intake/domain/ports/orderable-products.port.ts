import type { LineProblem } from '@cod/shared';
import type { IntakeScope } from '../intake';
import type { OperationContext } from './operation-context.port';

export interface OrderedUnits {
  readonly variantId: string;
  readonly quantity: number;
}

export interface OrderableProductsPort {
  problemsOf(
    ctx: OperationContext,
    scope: IntakeScope,
    lines: readonly OrderedUnits[],
  ): Promise<readonly LineProblem[]>;
}
