import { z } from 'zod';
import { PACK_MAX_COMPONENTS, PACK_MAX_QUANTITY } from '../catalog-packs/constants';
import { byCoreId, pricingIdSchema } from './core-id';
import { invalidQuoteRequest } from './error-codes';

/** Units of one variant inside ONE pack. */
export interface PackedUnits {
  readonly variantId: string;
  readonly quantity: number;
}

const MAX_UNITS_IN_A_PACK = PACK_MAX_COMPONENTS * PACK_MAX_QUANTITY;

const packedUnitsSchema = z.object(
  {
    variantId: pricingIdSchema,
    quantity: z
      .number(invalidQuoteRequest)
      .int(invalidQuoteRequest)
      .min(1, invalidQuoteRequest)
      .max(MAX_UNITS_IN_A_PACK, invalidQuoteRequest),
  },
  invalidQuoteRequest,
);

const namesEachVariantOnce = (contents: readonly PackedUnits[]): boolean =>
  new Set(contents.map(({ variantId }) => variantId)).size === contents.length;

const inVariantOrder = <Units extends PackedUnits>(contents: readonly Units[]): Units[] =>
  [...contents].sort((left, right) => byCoreId(left.variantId, right.variantId));

/** Most units one order holds, packs and the products in them both counted. */
export const MAX_ORDER_UNITS = 5_000;
/** Most products the packs of one order hold, each different pack counted once however often it is ordered. */
export const MAX_ORDER_PACKED_PRODUCTS = 200;
const EQUAL_LINES_FACTOR = 2;
/** Most products the packs of one request name, equal lines counted each time: what keeps its size bounded. */
export const MAX_SENT_PACKED_PRODUCTS = EQUAL_LINES_FACTOR * MAX_ORDER_PACKED_PRODUCTS;

/** What is in one pack of a cart line, sorted by variant. */
export const packContentsSchema = z
  .array(packedUnitsSchema, invalidQuoteRequest)
  .min(1, invalidQuoteRequest)
  .max(MAX_ORDER_PACKED_PRODUCTS, invalidQuoteRequest)
  .refine(namesEachVariantOnce, invalidQuoteRequest)
  .transform(inVariantOrder);

/** Why the whole order is too large, whatever is in one pack. */
export const ORDER_SIZE_REASONS = ['too-many-units', 'too-many-products'] as const;
/** One of {@link ORDER_SIZE_REASONS}. */
export type OrderSizeReason = (typeof ORDER_SIZE_REASONS)[number];

/** Why the contents of a cart line cannot be sold. */
export const PACK_PROBLEM_REASONS = ['choice-needed', 'pack-changed', 'not-available', ...ORDER_SIZE_REASONS] as const;
/** One of {@link PACK_PROBLEM_REASONS}. */
export type PackProblemReason = (typeof PACK_PROBLEM_REASONS)[number];

/** A line a quote refuses for its contents, by the variant the client sent. */
export interface PackProblem {
  readonly variantId: string;
  readonly reason: PackProblemReason;
}

/** The size a quote refuses the order for, or null when a pack in it is wrong or nothing is. */
export const orderSizeReasonOf = (problems: readonly PackProblem[]): OrderSizeReason | null =>
  ORDER_SIZE_REASONS.find((size) => problems.length > 0 && problems.every(({ reason }) => reason === size)) ?? null;

/** A {@link PackProblem} on the wire. */
export const packProblemSchema = z.object({ variantId: z.string(), reason: z.enum(PACK_PROBLEM_REASONS) });

/** A cart line inside the server: `contents` is null for a product that is not a pack. */
export interface CartLineFacts {
  readonly variantId: string;
  readonly quantity: number;
  readonly contents: readonly PackedUnits[] | null;
}

/** A cart line as a request sends it: `contents` only for a pack. */
export type SentCartLine = Omit<CartLineFacts, 'contents'> & Partial<Pick<CartLineFacts, 'contents'>>;

/** The cart line of a parsed request line. */
export const cartLineOf = ({ variantId, quantity, contents = null }: SentCartLine): CartLineFacts => ({
  variantId,
  quantity,
  contents,
});

/** The request line of a cart line. */
export const quoteLineOf = ({ variantId, quantity, contents = null }: SentCartLine) => ({
  variantId,
  quantity,
  ...(contents === null ? {} : { contents: [...contents] }),
});

/** What keeps two lines of a cart or an order apart. */
export interface LineIdentityFacts {
  readonly variantId: string;
  readonly contents?: readonly PackedUnits[] | null;
  readonly giftOfferId?: string | null;
  readonly addonOfferId?: string | null;
  readonly parentVariantId?: string | null;
}

function soldAsKeyOf({ variantId, giftOfferId, addonOfferId, parentVariantId }: LineIdentityFacts): string {
  if (addonOfferId) return `addon:${addonOfferId}:${variantId}:${parentVariantId ?? ''}`;
  if (giftOfferId) return `gift:${giftOfferId}:${variantId}`;
  return `cart:${variantId}`;
}

/** The key of a cart line: one variant sold the same way with the same contents. */
export function cartLineKeyOf(line: LineIdentityFacts): string {
  const soldAs = soldAsKeyOf(line);
  if (!line.contents) return soldAs;
  const units = inVariantOrder(line.contents).map(({ variantId, quantity }) => `${variantId}x${String(quantity)}`);
  return `${soldAs}:contents:${units.join(',')}`;
}

/** A line the engine priced, as an order stores it; `giftOf` rules out a raw quote line, whose gifts would pass unseen. */
export interface PricedLineFacts {
  readonly variantId: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly totalPrice?: number;
  readonly giftOfferId?: string | null;
  readonly addonOfferId?: string | null;
  readonly giftOf?: never;
}

type Contents = CartLineFacts['contents'];

class ContentsInCartOrder {
  private readonly left: { readonly line: CartLineFacts; units: number }[];

  constructor(cart: readonly CartLineFacts[]) {
    this.left = cart.map((line) => ({ line, units: line.quantity }));
  }

  take(variantId: string, quantity: number): { readonly contents: Contents; readonly quantity: number }[] {
    const taken = new Map<string, { readonly contents: Contents; readonly quantity: number }>();
    let wanted = quantity;
    for (const held of this.left) {
      const units = held.line.variantId === variantId ? Math.min(held.units, wanted) : 0;
      if (units === 0) continue;
      held.units -= units;
      wanted -= units;
      const key = cartLineKeyOf(held.line);
      taken.set(key, { contents: held.line.contents, quantity: (taken.get(key)?.quantity ?? 0) + units });
    }
    if (wanted > 0) throw new Error(`The cart holds ${String(wanted)} fewer of variant ${variantId} than were priced`);
    return [...taken.values()];
  }
}

/** The priced lines with what is in each pack: handed out in cart order, paid units first, gifts last. */
export function withContentsOf<L extends PricedLineFacts>(
  lines: readonly L[],
  cart: readonly CartLineFacts[],
): readonly (L & { contents: Contents })[] {
  const contents = new ContentsInCartOrder(cart);
  const withContents = new Map<L, readonly (L & { contents: Contents })[]>();
  const cartLines = lines.filter((line) => !line.addonOfferId);
  const paidThenGifts = [
    ...cartLines.filter((line) => !line.giftOfferId),
    ...cartLines.filter((line) => line.giftOfferId),
  ];
  for (const line of paidThenGifts) {
    withContents.set(
      line,
      contents.take(line.variantId, line.quantity).map((part) => ({
        ...line,
        ...part,
        ...(line.totalPrice === undefined ? {} : { totalPrice: line.unitPrice * part.quantity }),
      })),
    );
  }
  return lines.flatMap((line) => withContents.get(line) ?? [{ ...line, contents: null }]);
}
