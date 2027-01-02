import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import differences from './collection-differences.json';
import {
  amountOrNoneSchema,
  daySchema,
  noteSchema,
  occurredAtSchema,
  once,
  pageFields,
  signedAmountOrNoneSchema,
  signedAmountSchema,
} from './fields';
import { COLLECTION_ORDER_IDS_MAX, HELD_KEY_MAX_LENGTH } from './limits';
import type { MemberNamesView } from './members';
import type { ProfitLineKey } from './profit-line-rules';

export type CollectionDifferenceCategory = keyof typeof differences;

export interface CollectionDifferenceRule {
  readonly sign: 'minus' | 'plus' | 'either';
  /** Where profit counts the line; null for one that is no profit, or that its orders already tell. */
  readonly profitLine: ProfitLineKey | null;
}

/** Why a payout is not what was expected: each category with its sign and its place in profit (D6314). */
export const COLLECTION_DIFFERENCES = differences as Readonly<
  Record<CollectionDifferenceCategory, CollectionDifferenceRule>
>;

export const COLLECTION_DIFFERENCE_CATEGORIES = Object.keys(differences) as [
  CollectionDifferenceCategory,
  ...CollectionDifferenceCategory[],
];

/** The one category whose line names its orders. */
export const NAMES_ITS_ORDERS = 'missing-parcels' satisfies CollectionDifferenceCategory;

export const MIXED_DIFFERENCE = 'mixed';

/** The category of a collection's only line; `mixed` for several. */
export type CollectionDifferenceKind = CollectionDifferenceCategory | typeof MIXED_DIFFERENCE;

const orderIdsSchema = z.array(idSchema).max(COLLECTION_ORDER_IDS_MAX);

const differenceSchema = z.strictObject({
  category: z.enum(COLLECTION_DIFFERENCE_CATEGORIES),
  amount: signedAmountSchema,
});

interface DifferenceLine {
  readonly category: CollectionDifferenceCategory;
  readonly amount: number;
}

const hasItsSign = ({ category, amount }: DifferenceLine): boolean => {
  const { sign } = COLLECTION_DIFFERENCES[category];
  return sign === 'either' || (sign === 'plus') === amount > 0;
};

const tellsEachReasonOnce = (lines: readonly DifferenceLine[]): boolean =>
  new Set(lines.map(({ category }) => category)).size === lines.length && lines.every(hasItsSign);

const differencesOf = <Line extends z.ZodType<DifferenceLine>>(line: Line) =>
  z.array(line).max(COLLECTION_DIFFERENCE_CATEGORIES.length).refine(tellsEachReasonOnce);

export const collectionDifferenceSchema = differenceSchema.extend({ orderIds: orderIdsSchema.min(1).optional() });
export type CollectionDifferenceInput = z.output<typeof collectionDifferenceSchema>;

const heldKeySchema = z.string().min(1).max(HELD_KEY_MAX_LENGTH);

/** `amount` is what the carrier handed over, by default what is expected; `charges` the part of the open charges settled in it; `occurredAt` when the money was received, by default now. */
export const collectionBodySchema = z.strictObject({
  deliveryAgentId: idSchema,
  walletId: idSchema.nullable(),
  amount: amountOrNoneSchema.optional(),
  heldKey: heldKeySchema,
  charges: signedAmountOrNoneSchema.optional(),
  leaveOutOrderIds: orderIdsSchema.optional(),
  differences: differencesOf(collectionDifferenceSchema).optional(),
  occurredAt: occurredAtSchema.optional(),
  note: noteSchema.optional(),
  ...once,
});

/** `deliveredBefore` is a day in the business's time zone, today at the latest. */
export const openingBalanceBodySchema = z.strictObject({
  deliveryAgentId: idSchema,
  deliveredBefore: daySchema,
  heldKey: heldKeySchema,
  leaveOutOrderIds: orderIdsSchema.optional(),
  note: noteSchema,
  ...once,
});

/** A collection as typed so far: `differences` are the reasons typed, `unpaidOrderIds` the parcels ticked as not paid, `walletId` null for no wallet and absent for any. */
const payoutPreviewBodySchema = collectionBodySchema
  .pick({ deliveryAgentId: true, amount: true, heldKey: true, charges: true, leaveOutOrderIds: true })
  .extend({
    walletId: idSchema.nullable().optional(),
    differences: differencesOf(
      differenceSchema.extend({
        category: z.enum(COLLECTION_DIFFERENCE_CATEGORIES).exclude([NAMES_ITS_ORDERS]),
      }),
    ).optional(),
    unpaidOrderIds: orderIdsSchema.optional(),
  });

const openingPreviewBodySchema = openingBalanceBodySchema.omit({ note: true, idempotencyKey: true });

/** What a collection, or with `deliveredBefore` an opening balance, would save; it saves nothing. */
export const collectionPreviewBodySchema = z.union([payoutPreviewBodySchema, openingPreviewBodySchema]);

export const collectionUndoBodySchema = z.strictObject({ note: noteSchema, ...once });

const { limit } = pageFields;

export const heldOrdersQuerySchema = z.strictObject({
  deliveredBefore: daySchema.optional(),
  cursor: idSchema.optional(),
  limit,
});

export const collectionsQuerySchema = z.strictObject(pageFields);

/** What a carrier holds and is owed now; sums are decimal text, whole DZD. */
export interface CarrierHeldView {
  readonly held: string;
  readonly orderCount: number;
  /** Stands for every held order with its cash, its date and whether it is disputed, and for every charge: a collection sends it back. */
  readonly heldKey: string;
  /** What you owe the carrier; below 0 the carrier owes you. */
  readonly openCharges: string;
}

export interface CarrierCashView extends CarrierHeldView {
  readonly carrierAccountId: string;
  readonly name: string;
  readonly isDeleted: boolean;
  /** When the oldest cash held was collected; null while none is. */
  readonly oldestAt: string | null;
  /** The part of `held` whose delivery the carrier contradicts. */
  readonly disputed: { readonly amount: string; readonly orderCount: number };
  /** `held` less `openCharges`: above 0 the carrier owes you. */
  readonly balance: string;
  readonly paidToday: string;
  /** The payout received last that was not undone, an opening balance left out. */
  readonly lastCollection: { readonly id: string; readonly occurredAt: string; readonly receivedAmount: number } | null;
}

export interface CarrierCashSummaryView {
  readonly carriers: readonly CarrierCashView[];
}

export interface CarrierHeldOrderView {
  readonly id: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  readonly amount: number;
  readonly endedAt: string;
  /** The carrier contradicts this delivery, so it will not pay for it now. */
  readonly suggestLeaveOut: boolean;
}

export interface HeldOrdersView {
  readonly rows: readonly CarrierHeldOrderView[];
  readonly nextCursor: string | null;
  /** Of every order that matches, not of this page. */
  readonly amount: string;
  readonly orderCount: number;
  /** What an opening balance of that day settles; without a day, all that is open. */
  readonly charges: string;
  /** Of everything held, whatever the day. */
  readonly heldKey: string;
}

export interface CollectionDifferenceView {
  readonly category: CollectionDifferenceCategory;
  readonly amount: number;
}

/** One recorded payout of a carrier; amounts are whole DZD. */
export interface CollectionView {
  readonly id: string;
  readonly carrierAccountId: string;
  /** Null when the money did not go into a wallet. */
  readonly walletId: string | null;
  readonly coveredAmount: number;
  readonly charges: number;
  readonly expectedAmount: number;
  readonly receivedAmount: number;
  readonly difference: number;
  readonly differences: readonly CollectionDifferenceView[];
  readonly differenceCategory: CollectionDifferenceKind | null;
  readonly orderCount: number;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly isOpeningBalance: boolean;
  readonly note: string | null;
  readonly actorId: string | null;
  /** When the money was received. */
  readonly occurredAt: string;
  /** When it was typed. */
  readonly createdAt: string;
  readonly undoneAt: string | null;
  readonly undoneById: string | null;
  readonly undoNote: string | null;
}

/** What a collection or an opening balance would save, in whole DZD. */
export interface CollectionPreviewView {
  readonly orderCount: number;
  readonly coveredAmount: number;
  readonly charges: number;
  readonly expectedAmount: number;
  readonly receivedAmount: number;
  readonly difference: number;
  /** The cash of the parcels ticked as not paid. */
  readonly unpaidAmount: number;
  /** The part of `difference` that neither those parcels nor a typed reason tells. */
  readonly unexplained: number;
  /** It writes money off, or goes into no wallet, and the note says why. */
  readonly needsNote: boolean;
  /** Whether who asks may record it; if not, it takes a member who may correct what a carrier owes. */
  readonly isAllowed: boolean;
}

export interface CollectionsView {
  readonly rows: readonly CollectionView[];
  readonly nextCursor: string | null;
  readonly members: MemberNamesView;
}

export interface UndoneCollectionView extends CollectionView {
  /** Whether the wallet is now below 0; only for who may see balances. */
  readonly isOverdrawn?: boolean;
}
