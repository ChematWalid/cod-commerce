import {
  type CartLineFacts,
  cartLineKeyOf,
  cartLineOf,
  type PackedUnits,
  type QuoteLine,
  quoteLineOf,
  type QuoteRequestInput,
  type SentCartLine,
  unitsPerVariant,
  type VariantQuantity,
  withContentsOf,
} from '@cod/shared';
import type { EditBuyer } from './edit-diff';

/** One line of an order's read model as an edit rebuilds and rewrites it (#353): whole DZD, ids as decimal text. */
export interface EditItem {
  readonly variantId: string;
  readonly productId: string | null;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly totalPrice: number;
  readonly offerIds: readonly string[];
  readonly kind: 'cart' | 'gift' | 'addon' | null;
  readonly originalUnitPrice: number | null;
  readonly giftOfferId: string | null;
  readonly addonOfferId: string | null;
  readonly parentVariantId: string | null;
  readonly contents: readonly PackedUnits[] | null;
}

/** A line an edit writes, under the id its row takes. */
export type NewEditItem = EditItem & { readonly id: string };

/** What a pack held when it was recorded, with the product and list price of each part as they were. */
export interface RecordedPack {
  readonly variantId: string;
  readonly contents: readonly PackedUnits[];
  readonly products: ReadonlyMap<string, { readonly productId: string; readonly listPrice: number }>;
}

type SoldAs = Pick<EditItem, 'variantId' | 'giftOfferId' | 'addonOfferId' | 'parentVariantId'>;

/** A line as it is sold, at the engine's unit price. */
export type SoldLine = SoldAs & Pick<EditItem, 'quantity' | 'unitPrice'>;

/**
 * What keeps a Vendure line apart from another of the same variant: the gift or add-on offer behind it, an add-on's
 * parent line (D4302 gotcha 4), and whether it only holds the stock of what is inside packs (D6708).
 */
export type LineIdentity = SoldAs & { readonly isPackContent: boolean };

export type KeyedQuantity = LineIdentity & { readonly quantity: number };

export type TargetLine = KeyedQuantity & { readonly unitPrice: number };

/** One line whose quantity an edit moves from `from` to `to` (0 for a new or a removed line). */
export type LineChange = LineIdentity & { readonly from: number; readonly to: number };

export const stockKeyOf = (line: LineIdentity): string =>
  line.isPackContent ? `content:${line.variantId}` : cartLineKeyOf(identityOf(line));

/** An order's cart as the engine prices it: cart lines (gift units included, ADR 0004) and accepted add-ons. */
export interface EditCart {
  readonly lines: readonly CartLineFacts[];
  readonly addons: readonly { readonly offerId: string; readonly variantId: string; readonly quantity: number }[];
}

export interface CartUnits {
  readonly lines: readonly VariantQuantity[];
  readonly addons: readonly VariantQuantity[];
}

/** The edit's cart lines and the add-ons it drops. */
export interface CartInput {
  readonly lines: readonly SentCartLine[];
  readonly removeAddonOfferIds?: readonly string[];
}

/** Sums the lines of one variant with one content, in first-seen order: the engine splits gift units off itself. */
export function mergedByVariant(lines: readonly CartLineFacts[]): CartLineFacts[] {
  const merged = new Map<string, CartLineFacts>();
  for (const { variantId, quantity, contents } of lines) {
    const key = cartLineKeyOf({ variantId, contents });
    merged.set(key, { variantId, quantity: (merged.get(key)?.quantity ?? 0) + quantity, contents });
  }
  return [...merged.values()];
}

/** The cart an order holds, rebuilt from its read-model lines: add-on rows become add-ons, never cart lines. */
export function storedCartOf(items: readonly EditItem[]): EditCart {
  return {
    lines: mergedByVariant(items.filter((item) => item.addonOfferId === null)),
    addons: items.flatMap(({ addonOfferId, variantId, quantity }) =>
      addonOfferId === null ? [] : [{ offerId: addonOfferId, variantId, quantity }],
    ),
  };
}

/** The edited cart: the agent's lines (a variant sent twice counts once), and the stored add-ons it keeps. */
export function editedCartOf(stored: EditCart, input: CartInput): EditCart {
  const removed = new Set(input.removeAddonOfferIds ?? []);
  return {
    lines: mergedByVariant(input.lines.map(cartLineOf)),
    addons: stored.addons.filter((addon) => !removed.has(addon.offerId)),
  };
}

/** Units per variant of a cart, add-ons included: what the audit diff compares. */
export const quantitiesOf = ({ lines, addons }: CartUnits): ReadonlyMap<string, number> =>
  unitsPerVariant([...lines, ...addons]);

export const packsOf = ({ lines }: Pick<EditCart, 'lines'>): readonly CartLineFacts[] =>
  lines.filter(({ contents }) => contents !== null);

/**
 * The quote request of `cart` for `buyer` on the order's pricing `channel`, with the codes the order was placed with
 * (ADR 0004): never a business or store, which come from the order's own scope.
 */
export const quoteRequestOf = (
  cart: EditCart,
  buyer: EditBuyer,
  channel: QuoteRequestInput['channel'],
  codes: readonly string[],
): QuoteRequestInput => ({
  channel,
  lines: cart.lines.map(quoteLineOf),
  destination: {
    provinceCode: buyer.wilayaCode,
    townOns: buyer.communeOns,
    stopdesk: buyer.deliveryType === 'stopdesk',
  },
  phone: buyer.phoneE164,
  codes: [...codes],
  addons: cart.addons.map(({ offerId, variantId, quantity }) => ({ offerId, variantId, quantity })),
});

/** The lines the Vendure order must hold: each sold line once, and one free line per product inside its packs. */
export function vendureLinesOf(sold: readonly SoldLine[], contents: readonly PackedUnits[]): TargetLine[] {
  const held = new Map<string, TargetLine>();
  for (const line of sold) {
    const identity = identityOf({ ...line, isPackContent: false });
    const key = stockKeyOf(identity);
    const quantity = (held.get(key)?.quantity ?? 0) + line.quantity;
    held.set(key, { ...identity, quantity, unitPrice: line.unitPrice });
  }
  return [...held.values(), ...contents.map(contentLineOf)];
}

const contentLineOf = ({ variantId, quantity }: PackedUnits): TargetLine => ({
  ...{ variantId, giftOfferId: null, addonOfferId: null, parentVariantId: null, isPackContent: true },
  ...{ quantity, unitPrice: 0 },
});

const itemOf = (line: QuoteLine): Omit<EditItem, 'contents'> => ({
  variantId: line.variantId,
  productId: line.productId,
  quantity: line.quantity,
  unitPrice: line.unitPrice,
  totalPrice: line.totalPrice,
  giftOfferId: line.giftOf ?? null,
  addonOfferId: line.addonOf ?? null,
  parentVariantId: line.parentVariantId ?? null,
  ...(line.addonOf === undefined
    ? {
        offerIds: line.discounts.map((discount) => discount.offerId),
        kind: line.giftOf === undefined ? 'cart' : 'gift',
        originalUnitPrice: line.originalPrice,
      }
    : { offerIds: [line.addonOf], kind: 'addon', originalUnitPrice: null }),
});

/** The engine's priced lines as read-model rows (#353), each pack with what the edited `cart` put in it (D6703). */
export const itemsOf = (lines: readonly QuoteLine[], cart: readonly CartLineFacts[]): readonly EditItem[] =>
  withContentsOf(lines.map(itemOf), cart);

/**
 * The lines whose quantity moves: every held line and every target line by key, so a line the target drops goes to
 * 0 (its units released) and a new one comes from 0. Unchanged lines are left out.
 */
export function lineChangesOf(held: readonly KeyedQuantity[], target: readonly KeyedQuantity[]): LineChange[] {
  const changes = new Map<string, LineChange>();
  for (const line of held) changes.set(stockKeyOf(line), { ...identityOf(line), from: line.quantity, to: 0 });
  for (const line of target) {
    const key = stockKeyOf(line);
    changes.set(key, { ...identityOf(line), from: changes.get(key)?.from ?? 0, to: line.quantity });
  }
  return [...changes.values()].filter((change) => change.from !== change.to);
}

const identityOf = (line: LineIdentity): LineIdentity => ({
  variantId: line.variantId,
  giftOfferId: line.giftOfferId,
  addonOfferId: line.addonOfferId,
  parentVariantId: line.parentVariantId,
  isPackContent: line.isPackContent,
});

/**
 * The change as stock sees it: a line gives back at most the `allocated` units it holds (placement may short-allocate),
 * so a cut frees only those and another line of the variant cannot take more.
 */
export const stockChangeOf = (change: LineChange, allocated: number): LineChange =>
  change.to >= change.from ? change : { ...change, from: change.to + Math.min(change.from - change.to, allocated) };

export const touchedVariantsOf = (changes: readonly LineChange[]): string[] => [
  ...unitsPerVariant(changes.map(({ variantId, from, to }) => ({ variantId, quantity: Math.abs(to - from) }))).keys(),
];

export const addedUnitsOf = (changes: readonly LineChange[]): ReadonlyMap<string, number> =>
  unitsPerVariant(changes.map(({ variantId, from, to }) => ({ variantId, quantity: to - from })));
