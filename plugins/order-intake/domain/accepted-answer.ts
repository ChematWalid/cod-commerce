import type { PublicOrderAccepted, PublicOrderDraft } from '@cod/shared';
import type { TokenLine, VerifiedQuoteToken } from './intake';

/** Every line the order holds: the cart lines `l[]`, then the add-on lines `a[]` (ADR 0004, D2506). */
export const orderLinesOf = (token: VerifiedQuoteToken): readonly TokenLine[] => [...token.lines, ...token.addons];

const lineTotal = (line: TokenLine): number => line.unitPrice * line.quantity;

/** `Σ l + Σ a`: what the lines cost before the order discounts and delivery. */
export const subtotalOf = (token: VerifiedQuoteToken): number =>
  orderLinesOf(token).reduce((sum, line) => sum + lineTotal(line), 0);

/** `Σ d`: the order discounts the token signed. */
export const discountTotalOf = (token: VerifiedQuoteToken): number =>
  token.discounts.reduce((sum, discount) => sum + discount.amount, 0);

/** The buyer block of the answer: the draft's words, the phone already E.164; absent optional fields stay absent. */
function clientOf({ orderClient }: PublicOrderDraft): PublicOrderAccepted['orderClient'] {
  return {
    name: orderClient.name,
    phone: orderClient.phone,
    provinceCode: orderClient.provinceCode,
    townOns: orderClient.townOns,
    ...(orderClient.address === undefined ? {} : { address: orderClient.address }),
    ...(orderClient.note === undefined ? {} : { note: orderClient.note }),
  };
}

/** What the answer is built from: the claim's number (`null` while held) and the token and draft it was placed with. */
export interface AnswerBodySource {
  readonly track: string | null;
  readonly token: VerifiedQuoteToken;
  readonly draft: PublicOrderDraft;
}

/** Who the answer is for: the claim's id, plus {@link AnswerBodySource}. */
export interface AnswerSource extends AnswerBodySource {
  readonly id: string;
}

/** The 201 of a claim before it has an id: a hold stores it, completed with the id its row gets (D3411). */
export type AnswerBody = Omit<PublicOrderAccepted, 'id'>;

/**
 * The 201 of `POST /store/orders` without its id (D3402, D3428): every amount from the token, so a replay of the same
 * token answers the same totals; the lines carry no names or images.
 */
export function answerBodyOf({ track, token, draft }: AnswerBodySource): AnswerBody {
  return {
    status: 'pending',
    total: token.total,
    shippingPrice: token.shipping,
    subtotal: subtotalOf(token),
    discountTotal: discountTotalOf(token),
    discounts: token.discounts.map(({ offerId, amount, code }) => ({
      offerId,
      amount,
      ...(code === undefined ? {} : { code }),
    })),
    orderClient: clientOf(draft),
    orderItems: orderLinesOf(token).map((line) => ({
      variantId: line.variantId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      totalPrice: lineTotal(line),
    })),
    track,
  };
}

/** The 201 of `POST /store/orders` for the claim `id` ({@link answerBodyOf}). */
export function acceptedAnswerOf({ id, ...source }: AnswerSource): PublicOrderAccepted {
  return { id, ...answerBodyOf(source) };
}
