import { cartLineOf, type AgreedGoods, type LineProblem, type QuoteRequest, unitsTakenBy } from '@cod/shared';
import { keptLinesOf } from '../domain/kept-lines';
import { type AcceptedContents, packProblemsOf, type SentLine } from '../domain/pack-contents';
import { packStockProblemsOf } from '../domain/pack-stock';
import type { LineStockPort } from '../domain/ports/line-stock.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { LoadedCart } from '../domain/ports/pricing-snapshot-source.port';
import type { StoreScope } from '../domain/store-scope';
import type { EvaluatedCart } from './quote-projection';

export interface ContentsCheck {
  readonly contents: 'checked' | 'history';
  readonly accepted: readonly AcceptedContents[];
  readonly held: AgreedGoods;
}

const notAvailable = (variantId: string): LineProblem => ({ variantId, reason: 'not-available' });

export function refusedLinesOf(
  { lines, addons }: QuoteRequest,
  { packs, liveAcceptedIds, unavailableVariantIds, unsold }: LoadedCart,
  { contents, accepted, held }: ContentsCheck,
): LineProblem[] {
  const sentLines = lines.map((sent, line) => ({ ...cartLineOf(sent), line }));
  const isKept = keptLinesOf(sentLines, held, unsold);
  const refusedIds = unavailableVariantIds.filter((id) =>
    sentLines.some((line) => line.variantId === id && !isKept(line)),
  );
  const refused = refusedIds.map(notAvailable);
  if (contents === 'history') return refused;
  const pricedAddons = addons.filter(({ variantId }) => !packs.has(variantId)).map(cartLineOf);
  const sold = [...sentLines, ...pricedAddons].filter(({ variantId }) => !refusedIds.includes(variantId));
  return [...refused, ...packProblemsOf({ lines: sold, packs, accepted, liveAcceptedIds, isKept })];
}

export interface ProblemCheck {
  readonly lines: QuoteRequest['lines'];
  readonly stock: LineStockPort;
  readonly stockCheck: 'checked' | 'ignored';
}

const isNamedIn = (problems: readonly LineProblem[], sent: SentLine): boolean =>
  problems.some(({ variantId, line }) => variantId === sent.variantId && (line ?? sent.line) === sent.line);

export async function lineProblemsOf(
  ctx: OperationContext,
  scope: StoreScope,
  { priced, refusedLines, packs }: EvaluatedCart,
  { lines, stock, stockCheck }: ProblemCheck,
): Promise<LineProblem[]> {
  if (stockCheck === 'ignored') return [...refusedLines];
  const priceable = new Set(priced.lines.map(({ variantId }) => variantId));
  const cart = lines
    .map((sent, line): SentLine => ({ ...cartLineOf(sent), line }))
    .filter(({ variantId }) => priceable.has(variantId))
    .map((sent) => (isNamedIn(refusedLines, sent) ? { ...sent, contents: null } : sent));
  const addons = priced.tokenAddons.map(({ variantId, qty }) => ({ variantId, quantity: qty }));
  const stockProblems = await stock.problemsOf(ctx, scope, unitsTakenBy([...cart, ...addons]));
  const ofLines = stockProblems.filter(({ variantId }) => priceable.has(variantId));
  const others = cart.filter((sent) => !isNamedIn(ofLines, sent));
  return [...refusedLines, ...ofLines, ...packStockProblemsOf(others, packs, stockProblems)];
}
