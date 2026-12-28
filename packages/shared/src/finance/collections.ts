import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import differences from './collection-differences.json';
import {
  amountOrNoneSchema,
  noteSchema,
  once,
  pageFields,
  signedAmountOrNoneSchema,
  signedAmountSchema,
} from './fields';
import { COLLECTION_ORDER_IDS_MAX, HELD_KEY_MAX_LENGTH } from './limits';

export type CollectionDifferenceCategory = keyof typeof differences;

export interface CollectionDifferenceRule {
  readonly sign: 'minus' | 'plus' | 'either';
  /** Where profit counts the line; null for one that is no profit, or that its orders already tell. */
  readonly profitLine: string | null;
}

/** Why a payout is not what was expected: each category with its sign and its place in profit (D6314). */
export const COLLECTION_DIFFERENCES = differences as Readonly<
  Record<CollectionDifferenceCategory, CollectionDifferenceRule>
>;

export const COLLECTION_DIFFERENCE_CATEGORIES = Object.keys(differences) as [
  CollectionDifferenceCategory,
  ...CollectionDifferenceCategory[],
];

export const MIXED_DIFFERENCE = 'mixed';

/** The category of a collection's only line; `mixed` for several. */
export type CollectionDifferenceKind = CollectionDifferenceCategory | typeof MIXED_DIFFERENCE;

const orderIdsSchema = z.array(idSchema).max(COLLECTION_ORDER_IDS_MAX);

export const collectionDifferenceSchema = z.strictObject({
  category: z.enum(COLLECTION_DIFFERENCE_CATEGORIES),
  amount: signedAmountSchema,
  orderIds: orderIdsSchema.min(1).optional(),
});
export type CollectionDifferenceInput = z.output<typeof collectionDifferenceSchema>;

const heldKeySchema = z.string().min(1).max(HELD_KEY_MAX_LENGTH);

/** `amount` is what the carrier handed over, by default what is expected; `charges` the part of the open charges settled in it. */
export const collectionBodySchema = z.strictObject({
  deliveryAgentId: idSchema,
  walletId: idSchema.nullable(),
  amount: amountOrNoneSchema.optional(),
  heldKey: heldKeySchema,
  charges: signedAmountOrNoneSchema.optional(),
  leaveOutOrderIds: orderIdsSchema.optional(),
  differences: z.array(collectionDifferenceSchema).max(COLLECTION_DIFFERENCE_CATEGORIES.length).optional(),
  note: noteSchema.optional(),
  ...once,
});

/** `deliveredBefore` is a day in the business's time zone. */
export const openingBalanceBodySchema = z.strictObject({
  deliveryAgentId: idSchema,
  deliveredBefore: z.iso.date(),
  heldKey: heldKeySchema,
  note: noteSchema,
  ...once,
});

export const collectionUndoBodySchema = z.strictObject({ note: noteSchema, ...once });

const { limit } = pageFields;

export const heldOrdersQuerySchema = z.strictObject({
  deliveredBefore: z.iso.date().optional(),
  cursor: idSchema.optional(),
  limit,
});

export const collectionsQuerySchema = z.strictObject({ cursor: idSchema.optional(), limit });

/** An amount as decimal text, whole DZD, and the orders it is the cash of. */
export interface CashOfOrdersView {
  readonly amount: string;
  readonly orderCount: number;
}

/** What a carrier holds and is owed now; sums are decimal text, whole DZD. */
export interface CarrierHeldView {
  readonly held: string;
  readonly orderCount: number;
  /** Stands for every held order with its cash, and for the open charges: a collection sends it back. */
  readonly heldKey: string;
  /** What you owe the carrier; below 0 the carrier owes you. */
  readonly openCharges: string;
  /** The part of `held` no payout covers yet: delivered orders without a parcel that ended. */
  readonly uncollectable: CashOfOrdersView;
}

export interface CarrierCashView extends CarrierHeldView {
  readonly carrierAccountId: string;
  readonly name: string;
  readonly isDeleted: boolean;
  /** When the oldest cash held was collected; null while none is. */
  readonly oldestAt: string | null;
  /** The part of `held` whose delivery the carrier contradicts. */
  readonly disputed: CashOfOrdersView;
  /** `held` less `uncollectable` and `openCharges`: above 0 the carrier owes you. */
  readonly balance: string;
  readonly paidToday: string;
  /** The latest payout that was not undone, an opening balance left out. */
  readonly lastCollection: { readonly id: string; readonly createdAt: string; readonly receivedAmount: number } | null;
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
  /** False when no payout covers it yet, since no parcel of it ended. */
  readonly isCollectable: boolean;
}

export interface HeldOrdersView {
  readonly rows: readonly CarrierHeldOrderView[];
  readonly nextCursor: string | null;
  /** Of every order that matches, not of this page. */
  readonly amount: string;
  readonly orderCount: number;
  /** The part of `amount` no payout covers yet. */
  readonly uncollectable: CashOfOrdersView;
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
  readonly createdAt: string;
  readonly undoneAt: string | null;
  readonly undoneById: string | null;
  readonly undoNote: string | null;
}

export interface CollectionsView {
  readonly rows: readonly CollectionView[];
  readonly nextCursor: string | null;
}

export interface UndoneCollectionView extends CollectionView {
  /** Whether the wallet is now below 0; only for who may see balances. */
  readonly isOverdrawn?: boolean;
}
