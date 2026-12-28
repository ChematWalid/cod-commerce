import { cartLineOf, type LineProblem, type QuoteRequest } from '@cod/shared';
import { type AcceptedContents, packProblemsOf } from '../domain/pack-contents';
import type { LineStockPort } from '../domain/ports/line-stock.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { LoadedCart } from '../domain/ports/pricing-snapshot-source.port';
import type { StoreScope } from '../domain/store-scope';
import type { EvaluatedCart } from './quote-projection';

export interface ContentsCheck {
  readonly contents: 'checked' | 'history';
  readonly accepted: readonly AcceptedContents[];
}

const notAvailable = (variantId: string): LineProblem => ({ variantId, reason: 'not-available' });

export function refusedLinesOf(
  { lines, addons }: QuoteRequest,
  { packs, liveAcceptedIds, unavailableVariantIds }: LoadedCart,
  { contents, accepted }: ContentsCheck,
): LineProblem[] {
  const unsold = unavailableVariantIds.map(notAvailable);
  if (contents === 'history') return unsold;
  const sentLines = lines.map((sent, line) => ({ ...cartLineOf(sent), line }));
  const pricedAddons = addons.filter(({ variantId }) => !packs.has(variantId)).map(cartLineOf);
  const sold = [...sentLines, ...pricedAddons].filter(({ variantId }) => !unavailableVariantIds.includes(variantId));
  return [...unsold, ...packProblemsOf({ lines: sold, packs, accepted, liveAcceptedIds })];
}

export interface ProblemCheck {
  readonly stock: LineStockPort;
  readonly orderedBy: 'buyer' | 'staff';
}

export async function lineProblemsOf(
  ctx: OperationContext,
  scope: StoreScope,
  { priced, refusedLines }: EvaluatedCart,
  { stock, orderedBy }: ProblemCheck,
): Promise<LineProblem[]> {
  const outOfStock = orderedBy === 'buyer' ? await stock.problemsOf(ctx, scope, priced.lines) : [];
  return [...refusedLines, ...outOfStock];
}

export function eachProblemOnce(problems: readonly LineProblem[]): LineProblem[] {
  const keyOf = ({ variantId, reason, line }: LineProblem): string => [variantId, reason, line].join(':');
  return [...new Map(problems.map((problem) => [keyOf(problem), problem])).values()];
}
