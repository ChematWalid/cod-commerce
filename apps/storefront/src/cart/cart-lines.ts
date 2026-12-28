import {
  asksToChooseAgain,
  cartLineKeyOf,
  DISPLAY_NAME_SEPARATOR,
  type LineProblem,
  type LineProblemReason,
  type PublicQuote,
  type StorefrontCartQuoteBodyInput,
} from '@cod/shared';
import type { LiveQuoteSnapshot } from '../checkout/live-quote';
import type { CartLine } from '../client/cart-store';
import type { ChosenPack } from '../client/pack-selection';
import { isolated } from '../i18n/bidi';
import type { PackedDisplay } from './line-display';

export interface CartLineView {
  readonly key: string;
  readonly variantId: string;
  readonly quantity: number;
  readonly name: string;
  readonly variantLabel: string;
  readonly packed: readonly PackedDisplay[];
  readonly image: string | null;
  readonly totalPrice: number | null;
  readonly eachPrice: number | null;
  readonly problems: readonly LineProblemReason[];
}

type QuoteLine = PublicQuote['lines'][number];
export type QuotedCart = Pick<LiveQuoteSnapshot, 'quote' | 'body'>;

function boughtLineOf(quote: PublicQuote | null, variantId: string): QuoteLine | undefined {
  return quote?.lines.find(
    (line) => line.variantId === variantId && line.giftOf === undefined && line.addonOf === undefined,
  );
}

function isAbout(problem: LineProblem, line: CartLine, body: QuotedCart['body']): boolean {
  const sent = typeof problem.line === 'number' ? body?.lines[problem.line] : undefined;
  return sent === undefined ? problem.variantId === line.variantId : cartLineKeyOf(sent) === cartLineKeyOf(line);
}

const problemsOf = (line: CartLine, { quote, body }: QuotedCart): LineProblemReason[] => [
  ...new Set(quote?.lineProblems.filter((problem) => isAbout(problem, line, body)).map(({ reason }) => reason)),
];

type LinePrices = Pick<CartLineView, 'totalPrice' | 'eachPrice'>;

function pricesOf(line: CartLine, lines: readonly CartLine[], quote: PublicQuote | null): LinePrices {
  const bought = boughtLineOf(quote, line.variantId);
  const isPartlyFree = quote?.lines.some((each) => each.variantId === line.variantId && each.giftOf !== undefined);
  const isPricedAlone = lines.filter(({ variantId }) => variantId === line.variantId).length === 1;
  return {
    totalPrice: isPricedAlone ? (bought?.totalPrice ?? null) : null,
    eachPrice: isPricedAlone || isPartlyFree === true ? null : (bought?.unitPrice ?? null),
  };
}

export function cartLineViews(lines: readonly CartLine[], quoted: QuotedCart, fallbackName: string): CartLineView[] {
  return lines.map((line) => ({
    key: cartLineKeyOf(line),
    variantId: line.variantId,
    quantity: line.quantity,
    name: line.display?.name ?? fallbackName,
    variantLabel: line.display?.variantLabel ?? '',
    packed: line.packed ?? [],
    image: line.display?.image ?? null,
    ...pricesOf(line, lines, quoted.quote),
    problems: problemsOf(line, quoted),
  }));
}

export const keyOnceChosen = ({ variantId }: CartLineView, { contents }: ChosenPack): string =>
  cartLineKeyOf({ variantId, contents });

export const isToChooseAgain = ({ problems }: CartLineView): boolean => problems.some(asksToChooseAgain);

export function blockingLineOf(
  views: readonly CartLineView[],
  { status, body: quotedBody }: LiveQuoteSnapshot,
  body: StorefrontCartQuoteBodyInput | null,
): CartLineView | undefined {
  const isForThisCart = status === 'ready' && JSON.stringify(quotedBody) === JSON.stringify(body);
  return isForThisCart ? views.find(({ problems }) => problems.length > 0) : undefined;
}

export function lineTitle({ name, variantLabel }: Pick<CartLineView, 'name' | 'variantLabel'>): string {
  return [name, variantLabel]
    .filter((part) => part !== '')
    .map(isolated)
    .join(DISPLAY_NAME_SEPARATOR);
}

export function lineNamesOf(lines: readonly CartLine[], fallbackName: string): Readonly<Record<string, string>> {
  const entries = lines.map(
    ({ variantId, display }) => [variantId, lineTitle(display ?? { name: fallbackName, variantLabel: '' })] as const,
  );
  return Object.fromEntries(entries);
}
