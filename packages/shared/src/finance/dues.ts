import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import methods from './due-methods.json';
import { amountOrNoneSchema, amountSchema, noteSchema, occurredAtSchema, once, pageFields } from './fields';
import type { MemberNamesView } from './members';

export const DUE_KINDS = ['buyer-refund', 'carrier-compensation'] as const;
export type DueKind = (typeof DUE_KINDS)[number];

export const DUE_ENTRY_KINDS = [
  'proposal',
  'amount',
  'payment',
  'correction',
  'reversed',
  'given-back',
  'kept',
] as const;
/** An `amount` entry with no amount means no reduction: the refund follows the worked-out amount again. */
export type DueEntryKind = (typeof DUE_ENTRY_KINDS)[number];

export type DueState = 'owed' | 'to-answer' | 'overpaid' | 'settled';

export type DueMethod = keyof typeof methods;
export const DUE_METHODS = Object.keys(methods) as [DueMethod, ...DueMethod[]];

/** What a refund is listed by: one `to-review` was reduced before its worked-out amount changed, and is never in `settled`. */
export const REFUND_STATES = ['owed', 'overpaid', 'settled', 'to-review'] as const;
export type RefundState = (typeof REFUND_STATES)[number];

export const refundsQuerySchema = z.strictObject({ state: z.enum(REFUND_STATES).default('owed'), ...pageFields });

/** Money given to a buyer or received from a carrier; `occurredAt` is when, now at the latest. */
export const duePaymentBodySchema = z.strictObject({
  kind: z.literal('payment'),
  amount: amountSchema,
  walletId: idSchema,
  method: z.enum(DUE_METHODS),
  occurredAt: occurredAtSchema,
  note: noteSchema.optional(),
  ...once,
});

/** Takes `amount` back off the entry `correctsId`, on that entry's own day. */
export const dueCorrectionBodySchema = z.strictObject({
  kind: z.literal('correction'),
  correctsId: idSchema,
  amount: amountSchema,
  note: noteSchema,
  ...once,
});

/** `amount` is what staff agree to refund: the worked-out amount for no reduction, else less, and not below what was paid. `seen` is the worked-out amount they were shown. */
export const refundAmountBodySchema = z.strictObject({
  kind: z.literal('amount'),
  amount: amountOrNoneSchema,
  seen: amountOrNoneSchema,
  note: noteSchema,
  ...once,
});

export const REFUND_ENTRY_KINDS = ['payment', 'correction', 'amount'] as const satisfies readonly DueEntryKind[];
export type RefundEntryKind = (typeof REFUND_ENTRY_KINDS)[number];
export const refundEntryKindSchema = z.object({ kind: z.enum(REFUND_ENTRY_KINDS) });

export interface DueEntryView {
  readonly id: string;
  readonly kind: DueEntryKind;
  readonly amount: number | null;
  readonly occurredAt: string;
  readonly walletId: string | null;
  readonly method: DueMethod | null;
  readonly correctsId: string | null;
  readonly actorId: string | null;
  readonly note: string | null;
}

/** The most staff agreed to refund, who said so and when. */
export interface RefundCeiling {
  readonly amount: number;
  readonly actorId: string | null;
  readonly setAt: string;
}

/** Money owed back to a buyer, whole DZD, for a return or, with no `returnId`, for the exchange `codOrderId`. */
export interface RefundView {
  readonly id: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly orderNumber: string | null;
  readonly returnId: string | null;
  readonly dueAt: string;
  readonly state: DueState;
  /** What the app works out now: `amount` follows it, up to the ceiling staff set. */
  readonly proposed: number;
  readonly ceiling: RefundCeiling | null;
  /** The worked-out amount is no longer the one staff saw when they set the ceiling. */
  readonly toReview: boolean;
  readonly amount: number;
  readonly paid: number;
  /** Still to pay after `heldElsewhere`; below 0 the buyer was paid too much. */
  readonly left: number;
  /** Given too much on the other refunds of the order and its exchanges; 0 when nothing would be left here anyway. */
  readonly heldElsewhere: number;
  /** All open refunds of the order and its exchanges together, the same on each; below 0 to get back; null when no other is open. */
  readonly leftForOrder: number | null;
  readonly entries: readonly DueEntryView[];
}

export interface RefundsView {
  readonly rows: readonly RefundView[];
  readonly nextCursor: string | null;
  /** What is still to pay or to get back in all, each order with its exchanges counted once, as decimal text; null for `to-review`. */
  readonly total: string | null;
  readonly members: MemberNamesView;
}
