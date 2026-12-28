import { type CartLineFacts, withContentsOf } from '@cod/shared';
import type { TokenAddonLine, TokenCartLine, VerifiedQuoteToken } from './intake';
import type { GoodsLine } from './order-goods';

type Placed<Line> = Line & Pick<GoodsLine, 'itemId' | 'contents'>;

export interface PlacedLines {
  readonly cart: readonly Placed<TokenCartLine>[];
  readonly addons: readonly Placed<TokenAddonLine>[];
}

export const placedLinesOf = (
  token: VerifiedQuoteToken,
  cart: readonly CartLineFacts[],
  nextId: () => string,
): PlacedLines => ({
  cart: withContentsOf(token.lines, cart).map((line) => ({ ...line, itemId: nextId() })),
  addons: token.addons.map((line) => ({ ...line, itemId: nextId(), contents: null })),
});

export const goodsLinesOf = ({ cart, addons }: PlacedLines): readonly GoodsLine[] =>
  [...cart, ...addons].map(({ itemId, quantity, unitPrice, contents }) => ({
    itemId,
    quantity,
    totalPrice: unitPrice * quantity,
    contents,
  }));
