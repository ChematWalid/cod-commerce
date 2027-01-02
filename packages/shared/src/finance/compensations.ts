import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import type { DueEntryKind, DueEntryView, DueState } from './dues';
import { amountOrNoneSchema, amountSchema, noteSchema, occurredAtSchema, once, pageFields } from './fields';
import type { MemberNamesView } from './members';

/** What a compensation is listed by: `to-answer` are the parcels that are not lost, whose money was neither given back nor kept. */
export const COMPENSATION_STATES = ['owed', 'to-answer', 'settled'] as const satisfies readonly DueState[];
export type CompensationState = (typeof COMPENSATION_STATES)[number];

/** With `parcelId`, the compensation of that parcel whatever its state. */
export const compensationsQuerySchema = z.strictObject({
  state: z.enum(COMPENSATION_STATES).default('owed'),
  parcelId: idSchema.optional(),
  ...pageFields,
});

/** `amount` is what staff expect from the carrier, 0 when it refuses; `seen` the one they were shown, null for none yet. Lowering it needs a note. */
export const compensationAmountBodySchema = z.strictObject({
  kind: z.literal('amount'),
  amount: amountOrNoneSchema,
  seen: amountOrNoneSchema.nullable(),
  note: noteSchema.optional(),
  ...once,
});

/** `walletId` is the wallet the money leaves, null when the carrier takes it from the next payout. */
export const compensationGivenBackBodySchema = z.strictObject({
  kind: z.literal('given-back'),
  amount: amountSchema,
  walletId: idSchema.nullable(),
  occurredAt: occurredAtSchema,
  note: noteSchema.optional(),
  ...once,
});

/** The carrier lets you keep `amount` of what it paid for a parcel that is not lost. */
export const compensationKeptBodySchema = z.strictObject({
  kind: z.literal('kept'),
  amount: amountSchema,
  note: noteSchema,
  ...once,
});

export const COMPENSATION_ENTRY_KINDS = [
  'payment',
  'correction',
  'amount',
  'given-back',
  'kept',
] as const satisfies readonly DueEntryKind[];
export type CompensationEntryKind = (typeof COMPENSATION_ENTRY_KINDS)[number];
export const compensationEntryKindSchema = z.object({ kind: z.enum(COMPENSATION_ENTRY_KINDS) });

/** What a carrier owes for one lost parcel, whole DZD. */
export interface CompensationView {
  readonly id: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly orderNumber: string | null;
  readonly parcelId: string;
  readonly carrierAccountId: string;
  readonly lostAt: string;
  readonly state: CompensationState;
  /** The parcel is not lost after all. */
  readonly isReversed: boolean;
  /** What staff expect; null until they say so. */
  readonly amount: number | null;
  readonly received: number;
  readonly givenBack: number;
  readonly kept: number;
  /** Still to receive, null while no amount was typed; once the parcel is not lost, still to give back or keep. */
  readonly left: number | null;
  /** The buy price of the lost goods, null when it is unknown or nothing is lost; absent without `inventory.buy-prices` and from a refusal. */
  readonly goodsCost?: number | null;
  readonly entries: readonly DueEntryView[];
}

export interface CompensationsView {
  /** Oldest first, those with no amount yet before the others. */
  readonly rows: readonly CompensationView[];
  readonly nextCursor: string | null;
  /** The `left` of every compensation in this state, not of this page, as decimal text. */
  readonly total: string;
  readonly members: MemberNamesView;
}
