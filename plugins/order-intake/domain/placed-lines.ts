import { type CartLineFacts, unitsTakenBy, type VariantQuantity, withContentsOf } from '@cod/shared';
import type { TokenAddonLine, TokenCartLine, TokenLine, VerifiedQuoteToken } from './intake';
import type { GoodsLine } from './order-goods';

type Placed<Line> = Line & GoodsLine;

export interface PlacedLines {
  readonly cart: readonly Placed<TokenCartLine>[];
  readonly addons: readonly Placed<TokenAddonLine>[];
}

export function placedLinesOf(
  token: VerifiedQuoteToken,
  cart: readonly CartLineFacts[],
  nextId: () => string,
): PlacedLines {
  const placed = <Line extends TokenLine & Pick<GoodsLine, 'contents'>>(line: Line): Line & GoodsLine => ({
    ...line,
    itemId: nextId(),
    totalPrice: line.unitPrice * line.quantity,
  });
  return {
    cart: withContentsOf(token.lines, cart).map(placed),
    addons: token.addons.map((line) => placed({ ...line, contents: null })),
  };
}

export const goodsLinesOf = ({ cart, addons }: PlacedLines): readonly GoodsLine[] => [...cart, ...addons];

export const orderedUnitsOf = (lines: PlacedLines): readonly VariantQuantity[] => unitsTakenBy(goodsLinesOf(lines));
