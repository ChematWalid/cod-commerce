import { z } from 'zod';
import type { ReturnKind } from '../events/return-processed';
import { idSchema } from '../ids/id-schema';
import type { TrackingStatus } from '../statuses/tracking-statuses';
import { CORRECTED_PARCEL_ENDS, type CorrectedParcelEnd, type ParcelEnd, type ParcelEventSource } from './parcel-event';

const RETURNS_REVERSED_MAX = 50;
export const PARCEL_END_REASON_MAX = 500;
const endReason = z.string().trim().min(1).max(PARCEL_END_REASON_MAX);

/** The body of the request that marks a parcel lost: why, and on which day of the business. */
export const lostParcelBodySchema = z.strictObject({
  reason: endReason,
  lostAt: z.iso.date(),
});
export type LostParcelBody = z.output<typeof lostParcelBodySchema>;

const reversedReturns = z
  .array(idSchema)
  .min(1)
  .max(RETURNS_REVERSED_MAX)
  .refine((ids) => new Set(ids).size === ids.length, { message: 'duplicate ids' });

/** The body of the request that corrects how a parcel ended; `endId` is the end the member saw. */
export const correctParcelEndBodySchema = z
  .strictObject({
    endId: idSchema,
    to: z.enum(CORRECTED_PARCEL_ENDS),
    reason: endReason.optional(),
    lostAt: z.iso.date().optional(),
    reverseReturnIds: reversedReturns.optional(),
  })
  .refine(({ to, reason, lostAt }) => (to === 'lost' ? reason !== undefined && lostAt !== undefined : true), {
    message: 'a loss needs its reason and its day',
  })
  .refine(({ to, lostAt }) => to === 'lost' || lostAt === undefined, { message: 'only a loss has a day' });
export type CorrectParcelEndBody = z.output<typeof correctParcelEndBodySchema>;
export type CorrectParcelEndInput = z.input<typeof correctParcelEndBodySchema>;

/** Stock a correction leaves as it is: it was counted after what the correction undoes, and the count wins (D6154). */
export interface CountedSince {
  readonly name: string;
  readonly bucket: 'shelf' | 'damaged';
}

/** A processed return that a correction says never happened, with the units it moved. */
export interface UndoneReturn {
  readonly id: string;
  readonly kind: ReturnKind;
  readonly restock: number;
  readonly damaged: number;
  readonly missing: number;
}

export type UndoneStockMove =
  'off-shelf' | 'back-on-shelf' | 'off-damaged' | 'no-longer-missing' | 'no-longer-written-off';

/** Units of one item that undoing a return would move now. */
export interface UndoneUnits {
  readonly name: string;
  readonly move: UndoneStockMove;
  readonly quantity: number;
}

/** What undoing a return would do to the stock now: the units it moves, and the counts it leaves. */
export interface UndoneStock {
  readonly moves: readonly UndoneUnits[];
  readonly countedSince: readonly CountedSince[];
}

export type ContradictedReturn = UndoneReturn & UndoneStock;

/** What a member may do about a recorded end: correct it, correct it with a reason, or nothing. */
export type EndCorrectionRight = 'free' | 'with-reason';

/** The end a parcel has now. */
export interface ParcelEndView {
  readonly id: string;
  readonly end: ParcelEnd;
  readonly stageBefore: TrackingStatus;
  readonly endedAt: string;
  readonly source: ParcelEventSource;
  readonly reason: string | null;
  readonly isDisputed: boolean;
  /** The carrier reports goods coming back of a parcel the buyer kept a part of, as expected. */
  readonly isRefusedPartReported?: true;
  readonly correction: EndCorrectionRight | null;
  /** The day (`YYYY-MM-DD`) from which a member may correct it if the carrier says nothing new; null when it is not about time. */
  readonly correctableFrom: string | null;
  /** Whether the member may also say that it was lost. */
  readonly mayBeLost: boolean;
  /** What correcting a loss would leave as it is; empty for any other end. */
  readonly countedSince: readonly CountedSince[];
}

/** A recorded end that was wrong. `by` names the member; null for the carrier. */
export interface ParcelEndCorrectionView {
  readonly from: ParcelEnd;
  readonly to: CorrectedParcelEnd;
  readonly correctedAt: string;
  readonly source: ParcelEventSource;
  readonly by: string | null;
  readonly note: string | null;
  readonly countedSince: readonly CountedSince[];
}
