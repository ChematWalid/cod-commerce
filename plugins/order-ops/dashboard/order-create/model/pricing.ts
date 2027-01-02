import {
  type CartRefusal,
  cartRefusalOf,
  type ExchangeAmounts,
  LINE_PROBLEM_LIMITS,
  type LineProblem,
  type LineProblemReason,
  lineProblemsSchema,
} from '@cod/shared';
import { codeOf } from '../../model/api-error';
import type { OrderDetailDto } from '../../order-detail/dto';
import type { EditPreviewDto, ExchangeQuoteDto, PrefillDto, QuoteDto } from '../dto';
import { type FormField, type LineDraft, lineKeyOf } from './form';

type SentLine = Pick<LineDraft, 'variantId' | 'contents'>;
export type LineProblems = ReadonlyMap<string, readonly LineProblemReason[]>;

export type PricingStatus = 'idle' | 'pending' | 'error' | 'ready';

export interface PricingView {
  readonly status: PricingStatus;
  readonly total: number | null;
  readonly shipping: number | null;
  readonly discounts: number | null;
  readonly delta: number | null;
  readonly hasPriceToday: boolean;
  readonly problems: LineProblems;
  readonly refusal: CartRefusal | null;
  readonly deliveryPriced: boolean;
  readonly lineTotals: ReadonlyMap<string, number>;
  readonly errorId: string | null;
  readonly amounts?: ExchangeAmounts;
}

export const IDLE_PRICING: PricingView = {
  status: 'idle',
  total: null,
  shipping: null,
  discounts: null,
  delta: null,
  hasPriceToday: true,
  problems: new Map(),
  refusal: null,
  deliveryPriced: true,
  lineTotals: new Map(),
  errorId: null,
};

function lineProblemIdOf(reason: LineProblemReason): string {
  switch (reason) {
    case 'not-available':
      return 'order-ops.form-line-unavailable';
    case 'sold-out':
      return 'order-ops.form-line-sold-out';
    case 'too-few-left':
      return 'order-ops.form-line-too-few-left';
    case 'choice-needed':
      return 'order-ops.form-line-choice-needed';
    case 'pack-changed':
      return 'order-ops.form-line-pack-changed';
    case 'too-many-units':
      return 'order-ops.form-line-too-many-units';
    case 'too-many-products':
      return 'order-ops.form-line-too-many-products';
  }
}

export const lineProblemTextOf = (reason: LineProblemReason) => ({
  id: lineProblemIdOf(reason),
  max: LINE_PROBLEM_LIMITS[reason],
});

function isAbout(problem: LineProblem, line: SentLine, lines: readonly SentLine[]): boolean {
  const sent = typeof problem.line === 'number' ? lines[problem.line] : undefined;
  return sent === undefined ? problem.variantId === line.variantId : lineKeyOf(sent) === lineKeyOf(line);
}

function refusedLinesOf(answered: unknown, lines: readonly SentLine[]): Pick<PricingView, 'problems' | 'refusal'> {
  const found = lineProblemsSchema.parse(answered);
  const reasonsOf = (line: SentLine) => [
    ...new Set(found.filter((problem) => isAbout(problem, line, lines)).map(({ reason }) => reason)),
  ];
  const problems = lines
    .map((line) => [lineKeyOf(line), reasonsOf(line)] as const)
    .filter(([, reasons]) => reasons.length > 0);
  return { problems: new Map(problems), refusal: found.length === 0 ? null : cartRefusalOf(found) };
}

export const pricingOfQuote = (quote: QuoteDto, lines: readonly SentLine[]): PricingView => ({
  ...IDLE_PRICING,
  status: 'ready',
  total: quote.total,
  shipping: quote.shipping,
  discounts: quote.discounts,
  ...refusedLinesOf(quote.lineProblems, lines),
  deliveryPriced: quote.deliveryPriced,
});

export const pricingOfExchangeQuote = (quote: ExchangeQuoteDto, lines: readonly SentLine[]): PricingView => ({
  ...pricingOfQuote(quote, lines),
  amounts: { credit: quote.credit, collect: quote.collect, owed: quote.owed },
});

export const pricingOfPreview = (preview: EditPreviewDto): PricingView => ({
  ...IDLE_PRICING,
  status: 'ready',
  total: preview.after.total,
  shipping: preview.after.shipping,
  discounts: preview.after.discounts,
  delta: preview.delta,
  hasPriceToday: preview.before !== null,
  lineTotals: new Map(preview.lines.map((line) => [lineKeyOf(line), line.lineTotal])),
});

export const pricingOfStored = (totals: OrderDetailDto['totals']): PricingView => ({
  ...IDLE_PRICING,
  status: 'ready',
  total: totals.total,
  shipping: totals.shipping,
  discounts: totals.discountTotal,
});

function lineProblemsIn(error: unknown): unknown {
  if (typeof error !== 'object' || error === null || !('extensions' in error)) return undefined;
  const { extensions } = error;
  if (typeof extensions !== 'object' || extensions === null || !('lineProblems' in extensions)) return undefined;
  return extensions.lineProblems;
}

const DELIVERY_UNAVAILABLE_CODE = 'order-ops.delivery-unavailable';

export const pricingOfError = (error: unknown, errorId: string, lines: readonly SentLine[]): PricingView => ({
  ...IDLE_PRICING,
  status: 'error',
  ...refusedLinesOf(lineProblemsIn(error), lines),
  deliveryPriced: codeOf(error) !== DELIVERY_UNAVAILABLE_CODE,
  errorId,
});

const REFUSAL_BLOCK_IDS: Readonly<Record<CartRefusal, string>> = {
  unavailable: 'order-ops.form-block-unavailable',
  pack: 'order-ops.form-block-pack',
  'too-many-units': 'order-ops.form-block-too-large',
  'too-many-products': 'order-ops.form-block-too-large',
};

interface BlockInput {
  readonly hasStore: boolean;
  readonly errors: ReadonlySet<FormField>;
  readonly pricing: PricingView;
  readonly changed: boolean;
}

export function submitBlockOf({ hasStore, errors, pricing, changed }: BlockInput): string | null {
  if (!hasStore) return 'order-ops.form-block-store';
  if (errors.has('lines')) return 'order-ops.form-block-lines';
  if (errors.size > 0) return 'order-ops.form-block-fields';
  if (!changed) return 'order-ops.form-block-unchanged';
  if (pricing.status === 'idle' || pricing.status === 'pending') return 'order-ops.form-block-pricing';
  if (pricing.refusal !== null) return REFUSAL_BLOCK_IDS[pricing.refusal];
  if (!pricing.deliveryPriced) return 'order-ops.form-block-delivery';
  return pricing.status === 'error' ? 'order-ops.form-block-quote-error' : null;
}

interface StateInput {
  readonly enabled: boolean;
  readonly caughtUp: boolean;
  readonly fetching: boolean;
  readonly failed: boolean;
  readonly error: unknown;
  readonly errorId: string;
  readonly lines: readonly SentLine[];
  readonly answer: PricingView | null;
}

const PENDING_PRICING: PricingView = { ...IDLE_PRICING, status: 'pending' };

export function pricingViewOf(input: StateInput): PricingView {
  if (!input.enabled) return IDLE_PRICING;
  if (!input.caughtUp || input.fetching) return PENDING_PRICING;
  if (input.failed) return pricingOfError(input.error, input.errorId, input.lines);
  return input.answer ?? PENDING_PRICING;
}

const isAnswered = ({ status }: PricingView): boolean => status === 'ready' || status === 'error';

type CountedLine = SentLine & Pick<LineDraft, 'quantity'>;

export interface KnownProblems {
  readonly problems: LineProblems;
  readonly lines: readonly CountedLine[];
}

const countedKeyOf = (line: CountedLine): string => `${lineKeyOf(line)} ${String(line.quantity)}`;

export function keepingProblems(
  pricing: PricingView,
  known: KnownProblems,
  lines: readonly CountedLine[],
): PricingView {
  if (isAnswered(pricing)) return pricing;
  const answered = new Set(known.lines.map(countedKeyOf));
  const unchanged = new Set(lines.filter((line) => answered.has(countedKeyOf(line))).map(lineKeyOf));
  return { ...pricing, problems: new Map([...known.problems].filter(([key]) => unchanged.has(key))) };
}

export const sameProblems = (some: LineProblems, others: LineProblems): boolean =>
  JSON.stringify([...some]) === JSON.stringify([...others]);

export const prefillProblemsOf = ({ items, calculated }: Pick<PrefillDto, 'items' | 'calculated'>): LineProblems =>
  refusedLinesOf(calculated.lineProblems, items).problems;
