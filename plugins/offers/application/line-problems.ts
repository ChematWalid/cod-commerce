import type { LineProblem } from '@cod/shared';
import type { LineStockPort } from '../domain/ports/line-stock.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { StoreScope } from '../domain/store-scope';
import type { EvaluatedCart } from './quote-projection';

export interface ProblemCheck {
  readonly stock: LineStockPort;
  readonly orderedBy: 'buyer' | 'staff';
}

export async function lineProblemsOf(
  ctx: OperationContext,
  scope: StoreScope,
  { priced, unavailableVariantIds }: EvaluatedCart,
  { stock, orderedBy }: ProblemCheck,
): Promise<LineProblem[]> {
  const outOfStock = orderedBy === 'buyer' ? await stock.problemsOf(ctx, scope, priced.lines) : [];
  return [...unavailableVariantIds.map(notAvailable), ...outOfStock];
}

export const notAvailable = (variantId: string): LineProblem => ({ variantId, reason: 'not-available' });
